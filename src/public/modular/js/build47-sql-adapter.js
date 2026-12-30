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
  const pendingCommands=new Map();
  async function command(command, data, id, version) {
    const key=JSON.stringify([command,id,version,data]);
    const requestId=pendingCommands.get(key)||newRequestId();
    pendingCommands.set(key,requestId);
    if(pendingCommands.size>128)pendingCommands.delete(pendingCommands.keys().next().value);
    try {
      const result=await request('modular-sync',{command,data,id,version,requestId});
      pendingCommands.delete(key);return result;
    } catch(error){
      if(error.status>=400&&error.status<500)pendingCommands.delete(key);
      throw error;
    }
  }
  window.MRASIM_SQL_ADAPTER = {fetchDb,command,authAction:(action,data={})=>request('action',{action,data,requestId:newRequestId()}),checkHealth:()=>request('modular-health'),syncNow:org=>request('branch-sync-now',{org})};
})();
