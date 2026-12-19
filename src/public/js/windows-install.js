'use strict';
const api=window.chrome.webview;
const install=document.querySelector('#install'),open=document.querySelector('#open'),folder=document.querySelector('#folder'),status=document.querySelector('#control-status'),activity=document.querySelector('#activity');
api.addEventListener('message',event=>{const m=event.data;if(m.kind==='status'){folder.value=m.folder;document.querySelector('#environment').textContent=m.windows+' · '+(m.x64?'x64':'غير مدعوم')+' · مساحة متاحة '+(m.freeBytes/1024**3).toFixed(1)+' GB';install.disabled=!m.x64||m.freeBytes<6*1024**3;return;}status.textContent=m.message||'';document.querySelector('#control-result').textContent=m.detail||m.log||'';if(m.kind==='complete'){activity.hidden=true;install.hidden=true;open.hidden=false;folder.disabled=true;}else if(m.kind==='error'){activity.hidden=true;install.disabled=false;folder.disabled=false;}});
install.addEventListener('click',()=>{install.disabled=true;folder.disabled=true;activity.hidden=false;status.textContent='بدء التثبيت…';api.postMessage({command:'install',folder:folder.value});});
open.addEventListener('click',()=>api.postMessage({command:'open'}));
api.postMessage({command:'status'});
