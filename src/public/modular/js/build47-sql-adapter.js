(function () {
  'use strict';
  window.MRASIM_PRODUCTION_SQL = true;
  let csrf = '';
  const base = './api.php?r=';
  async function request(route, body) {
    const headers = {Accept:'application/json'};
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers['X-CSRF-Token'] = csrf;
    }
    const res = await fetch(base + route, {credentials:'same-origin', cache:'no-store',
      method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});
    const out = await res.json();
    if (!res.ok || !out.ok) {
      if (res.status === 401) location.replace('./index.php#/login?mode=staff&next=modular');
      const error=new Error(out.error || 'تعذر تنفيذ العملية على الخادم.'); error.status=res.status; throw error;
    }
    return out.data;
  }
  async function fetchDb() {
    const data = await request('modular-db');
    csrf = data.meta.csrfToken;
    return data;
  }
  const newRequestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  let retryDb;
  function openRetryDb(){
    if(!retryDb)retryDb=new Promise((resolve,reject)=>{
      if(!globalThis.indexedDB){reject(new Error('التخزين الدائم للعمليات غير متاح.'));return;}
      const req=indexedDB.open('mrasim-command-retry-v1',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('pending');
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(new Error('التخزين قيد التحديث؛ أغلق النوافذ الأخرى.'));
    }).catch(e=>{retryDb=null;throw e;});
    return retryDb;
  }
  async function retryRecord(key,expected){
    const db=await openRetryDb();
    return new Promise((resolve,reject)=>{
      const tx=db.transaction('pending','readwrite');
      const store=tx.objectStore('pending');
      const get=store.get(key);let value;
      get.onsuccess=()=>{
        if(expected!==undefined){
          if(get.result===expected)store.delete(key);
        }else{
          value=get.result||newRequestId();
          if(!get.result)store.put(value,key);
        }
      };
      tx.oncomplete=()=>resolve(value);
      tx.onabort=()=>reject(tx.error||new Error('تعذر حفظ مرجع العملية.'));
      tx.onerror=()=>reject(tx.error||new Error('تعذر حفظ مرجع العملية.'));
    });
  }
  async function command(command, data, id, version) {
    const payload={command,data,id,version};
    // No persistent storage of raw request data or account information.
    const {key}=await request('modular-command-key',payload);
    if(!/^[a-f0-9]{64}$/.test(key))throw Error('مرجع العملية غير صالح.');
    const requestId=await retryRecord(key);
    try {
      const result=await request('modular-sync',{...payload,requestId});
      try{await retryRecord(key,requestId);}catch(e){console.warn('MRASIM retry cleanup pending');}
      return result;
    } catch(error){
      if([400,404,409,422].includes(error.status)){
        try{await retryRecord(key,requestId);}catch(e){console.warn('MRASIM retry cleanup pending');}
      }
      throw error;
    }
  }
  window.MRASIM_SQL_ADAPTER = {fetchDb,command,auditVerification:()=>request('modular-audit-verify'),auditPage:filter=>request('modular-audit-page',filter),queuePage:filters=>request('modular-queue-page',filters),bookingPreview:data=>request('modular-booking-preview',data),authAction:(action,data={})=>request('action',{action,data,requestId:newRequestId()}),checkHealth:()=>request('modular-health'),syncNow:org=>request('branch-sync-now',{org})};
})();
