'use strict';
const api=window.chrome.webview;
const install=document.querySelector('#install'),open=document.querySelector('#open'),folder=document.querySelector('#folder'),status=document.querySelector('#control-status'),activity=document.querySelector('#activity');
const stages=[['files','تجهيز المجلدات ونسخ ملفات مراسيم'],['vc','تجهيز متطلبات Windows'],['webview','التحقق من محرك عرض الواجهات'],['php','فحص PHP وإعداداته'],['mysql','فحص محرك قاعدة البيانات'],['caddy','فحص خادم الاتصال'],['jdk','فحص أدوات بناء التطبيق'],['android','التحقق من ملفات Android'],['finish','التحقق النهائي من التثبيت']];
const stageState=new Map(),stageFiles=new Map();let activeStage=null;
function renderStages(){
  const root=document.querySelector('#install-stages');root.replaceChildren();
  for(const [id,title] of stages){
    const state=stageState.get(id)||'PENDING',li=document.createElement('li');li.dataset.stage=id;li.dataset.state=state;
    const label=document.createElement('span');label.textContent=({PENDING:'○ ',RUNNING:'◌ ',DONE:'✓ ',FAILED:'× '}[state]||'○ ')+title;li.append(label);
    const file=document.createElement('small');file.dataset.stageFile=id;file.textContent=stageFiles.get(id)||'';li.append(file);root.append(li);
  }
  document.querySelector('#stage-count').textContent=`اكتملت ${stages.filter(([id])=>stageState.get(id)==='DONE').length} من ${stages.length} مراحل`;
}
function showFile(value){
  const text=String(value||'');document.querySelector('#install-current-file').textContent=text;
  stageFiles.set(activeStage||'files',text);
  const active=document.querySelector(`[data-stage-file="${activeStage||'files'}"]`);if(active)active.textContent=text;
  const list=document.querySelector('#install-files');if(list.lastElementChild?.textContent===text)return;
  const item=document.createElement('li');item.textContent=text;list.append(item);
  while(list.children.length>100)list.firstElementChild.remove();
}
api.addEventListener('message',event=>{
  const m=event.data;
  if(m.kind==='status'){folder.value=m.folder;document.querySelector('#environment').textContent=m.windows+' · '+(m.x64?'x64':'غير مدعوم')+' · مساحة متاحة '+(m.freeBytes/1024**3).toFixed(1)+' GB';install.disabled=!m.x64||m.freeBytes<6*1024**3;return;}
  if(m.kind==='stage'){
    if(!stages.some(([id])=>id===m.stage)||!['RUNNING','DONE'].includes(m.state))return;
    stageState.set(m.stage,m.state);if(m.state==='RUNNING')activeStage=m.stage;renderStages();return;
  }
  if(m.kind==='file'){showFile(m.file);return;}
  status.textContent=m.message||'';document.querySelector('#control-result').textContent=m.detail||m.log||'';
  if(m.kind==='complete'){activity.hidden=true;install.hidden=true;open.hidden=false;folder.disabled=true;activeStage=null;}
  else if(m.kind==='error'){const failedStage=stages.some(([id])=>id===m.stage)?m.stage:activeStage;if(failedStage){stageState.set(failedStage,'FAILED');status.textContent=(m.message||'فشل التثبيت.')+' المرحلة: '+stages.find(([id])=>id===failedStage)[1]+'.';}renderStages();activity.hidden=true;open.hidden=true;install.hidden=false;install.disabled=false;install.textContent='إعادة محاولة التثبيت';folder.disabled=false;activeStage=null;}
});
install.addEventListener('click',()=>{stageState.clear();stageFiles.clear();activeStage=null;renderStages();document.querySelector('#install-files').replaceChildren();document.querySelector('#install-current-file').textContent='';open.hidden=true;install.hidden=false;install.disabled=true;folder.disabled=true;activity.hidden=false;document.querySelector('#control-result').textContent='';status.textContent='بدء التثبيت…';api.postMessage({command:'install',folder:folder.value});});
open.addEventListener('click',()=>api.postMessage({command:'open'}));
renderStages();api.postMessage({command:'status'});
