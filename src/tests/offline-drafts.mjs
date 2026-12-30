import assert from 'node:assert/strict';
import test from 'node:test';
import {saveDraft, listDrafts, syncDrafts} from '../public/js/offline.js';

// Simulate the IndexedDB callbacks used by the draft store.
function indexedDBStub() {
    const rows = new Map();
    const database = {
        transaction() {
            let aborted = false;
            const transaction = {
                abort() {
                    aborted = true;
                    queueMicrotask(() => transaction.onabort());
                },
                objectStore() { return store; },
            };
            const read = operation => {
                const request = {};
                queueMicrotask(() => {
                    request.result = structuredClone(operation());
                    request.onsuccess();
                    if (!aborted) queueMicrotask(() => transaction.oncomplete());
                });
                return request;
            };
            const store = {
                get: id => read(() => rows.get(id)),
                put: row => rows.set(row.id, structuredClone(row)),
                delete: id => rows.delete(id),
                index: () => ({
                    getAll: scope => read(() => [...rows.values()].filter(row => row.scope === scope)),
                }),
            };
            return transaction;
        },
    };
    return {
        open() {
            const request = {result: database};
            queueMicrotask(() => request.onsuccess());
            return request;
        },
    };
}

globalThis.indexedDB = indexedDBStub();
const org = 'org';
const extras = [{item_id: 'a'.repeat(32), quantity: '3'}];
const requirements = 'تجهيز الإضاءة\nتجربة مكبرات الصوت';

test('keeps requirements and quantities through a lost response and retry', async () => {
    const account = 'staff';
    const input = {requirements: requirements.replace('\n', '\r\n'), extras, note:'ملاحظة'};
    const saved = await saveDraft(account, org, 'طلب حجز', input);
    assert.equal(saved.payload.requirements, requirements);
    assert.deepEqual(await listDrafts('another-account', org), []);

    let initial;
    const failure = await syncDrafts(account, org, async command => {
        initial = command;
        throw new Error('Connection lost');
    });
    assert.equal(failure.pending, 1);
    assert.equal(initial.data.requirements, requirements);
    assert.deepEqual(initial.data.extras, extras);
    assert.equal(initial.data.draft, true);
    await assert.rejects(
        saveDraft(account, org, 'طلب حجز', {...input, requirements: 'مطلب آخر'}, saved.id),
        {code:'DRAFT_AWAITING_CONFIRMATION'},
    );
    const success = await syncDrafts(account, org, async command => {
        assert.deepEqual(command, initial);
        return {id:'server-booking'};
    });
    assert.equal(success.synced, 1);
    assert.deepEqual(await listDrafts(account, org), []);
});

test('loads existing drafts and permits correction after a conflict', async () => {
    const account = 'existing-staff';
    const old = await saveDraft(account, org, 'مسودة قديمة', {extras});
    assert.equal(old.payload.requirements, undefined);
    const conflict = await syncDrafts(account, org, async () => {
        throw Object.assign(new Error('تحتاج مراجعة'), {status:409});
    });
    assert.equal(conflict.conflicts, 1);
    const repaired = await saveDraft(account, org, old.description, {extras, requirements}, old.id);
    assert.notEqual(repaired.requestId, old.requestId);
    assert.equal(repaired.state, 'pending');
    assert.equal(repaired.payload.requirements, requirements);
    const cleared = await saveDraft(account, org, old.description, {extras, requirements:' '}, old.id);
    assert.equal(cleared.payload.requirements, undefined);
});

test('rejects invalid requirements and those beyond the server limits', async () => {
    const account = 'invalid-staff';
    const invalidValues = [123, 'a'.repeat(501), Array(81).fill('مطلب').join('\n'),
        Array(7).fill('a'.repeat(500)).join('\n'), 'invalid\u0000value'];
    for (const invalid of invalidValues) {
        await assert.rejects(saveDraft(account, org, 'مسودة', {requirements:invalid}), {code:'INVALID_DRAFT'});
    }
    const limit = 'م'.repeat(500);
    assert.equal((await saveDraft(account, org, 'مسودة', {requirements:limit})).payload.requirements, limit);
});

test('saving the customer form twice updates one local draft', async () => {
    const account = 'customer';
    globalThis.document = Object.assign(new EventTarget(), {getElementById:()=>null,querySelector:()=>null});
    globalThis.location = {hash:'#/client-request'};
    const {state} = await import('../public/js/shared.js');
    const {privateSubmit} = await import('../public/js/portal-private.js');
    state.session = {user:{id:account},org:{id:org}};
    const form = {dataset:{},isConnected:true,querySelector:()=>null};
    const button = {dataset:{mode:'local'}};
    const data = {
        resource_id:'b'.repeat(32),
        start:'2027-01-03T14:00',end:'2027-01-03T18:00',
        requirements,
    };
    await privateSubmit('booking-request',data,form,button);
    const draft = (await listDrafts(account,org))[0];
    assert.equal(form.dataset.local,draft.id);
    assert.equal(location.hash,'#/client-request?local='+draft.id);
    document.dispatchEvent(new Event('mrasim:connection'));
    assert.deepEqual(await listDrafts(account,org),[draft]);
    await privateSubmit('booking-request',{...data,requirements:'إضاءة بتجهيز مختلف'},form,button);
    const drafts = await listDrafts(account,org);
    assert.equal(drafts.length,1);
    assert.equal(drafts[0].id,draft.id);
    assert.equal(drafts[0].payload.requirements,'إضاءة بتجهيز مختلف');
});



// Native adapter regression: two independent page module contexts, one SQLite
// compare-and-put contract. Synthetic bridge; real APK upgrade is a field test.
test('native draft CAS preserves concurrent edits and retry identity across page contexts', async () => {
    const first=await import('../public/js/offline.js?native-context=one');
    const second=await import('../public/js/offline.js?native-context=two');
    let storage='';
    let collide=false;
    let concurrent;
    globalThis.MrasimNative={
        get:()=>storage,
        compareAndPutDrafts:(expected,replacement)=>{
            if(collide){
                collide=false;
                const rows=JSON.parse(storage||'{}');
                rows[concurrent.id]={...rows[concurrent.id],description:'concurrent edit'};
                storage=JSON.stringify(rows);
            }
            if(expected!==storage)return 0;
            storage=replacement;
            return 1;
        }
    };
    try{
        const account='native-staff';
        concurrent=await first.saveDraft(account,org,'existing',{note:'old'});
        const oldId=concurrent.requestId;
        collide=true;
        const created=await second.saveDraft(account,org,'new',{note:'new'});
        const before=await first.listDrafts(account,org);
        assert.equal(before.length,2);
        assert.equal(before.find(x=>x.id===concurrent.id).description,'concurrent edit');
        assert.equal(before.find(x=>x.id===concurrent.id).requestId,oldId);
        const received=new Set();
        const send=async command=>{received.add(command.requestId);await Promise.resolve();return {id:'server-'+command.requestId};};
        const reports=await Promise.all([first.syncDrafts(account,org,send),second.syncDrafts(account,org,send)]);
        assert.equal(received.size,2);
        assert.ok(received.has(oldId)&&received.has(created.requestId));
        assert.equal(reports.reduce((sum,x)=>sum+x.synced,0),2);
        assert.deepEqual(await second.listDrafts(account,org),[]);
    }finally{delete globalThis.MrasimNative;}
});
