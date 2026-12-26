'use strict';
const pending=new Map();let sequence=0;
const status=document.querySelector('#control-status');
function call(command,payload={}){return new Promise((resolve,reject)=>{const id=String(++sequence);pending.set(id,{resolve,reject});window.chrome.webview.postMessage({id,command,payload});});}
window.chrome.webview.addEventListener('message',event=>{const m=event.data;if(m.notice){status.textContent=m.notice;return;}const request=pending.get(m.id);if(!request)return;if(m.progress){status.textContent=m.progress;return;}pending.delete(m.id);m.ok?request.resolve(m.data):request.reject(new Error(m.error||'تعذرت العملية.'));});
let logoData='';
const logoInput=document.querySelector('#android-logo');
logoInput.addEventListener('change',async()=>{
 logoData='';const file=logoInput.files[0];const preview=document.querySelector('#android-preview');preview.hidden=true;
 if(!file)return;
 try{
  if(file.size>5*1024*1024)throw new Error('الشعار يجب ألا يتجاوز 5 ميغابايت.');
  const image=await createImageBitmap(file);
  try{
   if(image.width>8192||image.height>8192)throw new Error('أبعاد الشعار كبيرة جداً.');
   const canvas=document.createElement('canvas');canvas.width=512;canvas.height=512;
   const g=canvas.getContext('2d');const scale=Math.min(512/image.width,512/image.height);
   g.drawImage(image,(512-image.width*scale)/2,(512-image.height*scale)/2,image.width*scale,image.height*scale);
   logoData=canvas.toDataURL('image/png');
   if(logoData.length>700000)throw new Error('تعذر تقليل حجم الشعار؛ اختر صورة أبسط.');
   preview.src=logoData;preview.hidden=false;
  }finally{image.close();}
 }catch(error){logoData='';logoInput.value='';status.textContent=error.message;}
});
document.querySelector('#android-target').addEventListener('change',()=>{logoData='';logoInput.value='';document.querySelector('#android-preview').hidden=true;});
let distributedRuntime=false,branchRuntimeReady=true;
function enforceRuntimeControls(){
 document.querySelector('[data-command="export"]').disabled=!branchRuntimeReady;
 for(const command of ['backup','schedule'])document.querySelector('[data-command="'+command+'"]').disabled=distributedRuntime;
}
const renewButton=document.querySelector('#renew-branch-lease');
renewButton.addEventListener('click',async()=>{
 renewButton.disabled=true;status.textContent='جارٍ فتح إدارة تفويض الفرع…';
 try{await call('renew-branch',{});status.textContent='تم فتح إدارة تفويض الفرع.';}
 catch(error){status.textContent=error.message;}
 finally{const form=document.querySelector('#control-form');form.elements.passphrase.value='';form.elements.confirm.value='';renewButton.disabled=false;}
});
async function refresh(){const s=await call('status');document.querySelector('#institution').textContent=s.name||'المؤسسة';document.querySelector('#destination').value=s.destination;
 renewButton.hidden=s.independentBranch!==true;distributedRuntime=s.distributedRuntime===true;branchRuntimeReady=s.branchRuntimeReady!==false;
 document.querySelector('#branch-recovery-note').hidden=!distributedRuntime;
 if(s.targets?.length){const select=document.querySelector('#android-target');const organization=s.targets.find(t=>t.kind==='ORG');const ordered=organization?[organization,...s.targets.filter(t=>t!==organization)]:s.targets;select.replaceChildren(...ordered.map(t=>{const option=document.createElement('option');option.value=t.kind+':'+t.id;option.textContent=t.name+' — '+({ORG:'المؤسسة — جميع الفروع (موصى به)',BRANCH:'فرع',HALL:'قاعة'}[t.kind]||t.kind);return option;}));}
 status.textContent=!branchRuntimeReady?'تعذر التحقق من مرجعية الخادم؛ التصدير غير متاح.':s.scheduled?'النسخ اليومي مفعّل.':'جاهز — النسخ اليومي غير مفعّل.';enforceRuntimeControls();}
document.querySelectorAll('[data-command]').forEach(button=>button.addEventListener('click',async()=>{const form=document.querySelector('#control-form');const payload=Object.fromEntries(new FormData(form));payload.confirmStop=form.elements.confirmStop.checked;const [kind,id]=form.elements.androidTarget.value.split(':');payload.targetKind=kind;payload.targetId=id;payload.logoData=button.dataset.command==='export'?logoData:'';const controls=[...form.querySelectorAll('button,input,select')];controls.forEach(c=>c.disabled=true);status.textContent='جارٍ تنفيذ العملية…';document.querySelector('#control-result').textContent='';try{const result=await call(button.dataset.command,payload);status.textContent=result.action==='stop'?'تم إيقاف الخادم بأمان. أعد فتح مراسيم لتشغيله.':result.action==='extract'?'تم التحقق والاستخراج في مجلد مستقل. لم تُستبدل قاعدة البيانات.':result.action==='schedule'?'تم تفعيل النسخ اليومي.':result.action==='disable'?'تم تعطيل النسخ اليومي.':'اكتملت العملية بنجاح.';document.querySelector('#control-result').textContent=[result.file,result.restoreFolder,result.sha256&&'SHA-256: '+result.sha256].filter(Boolean).join('\n');}catch(error){status.textContent=error.message;}finally{form.elements.passphrase.value='';form.elements.confirm.value='';payload.passphrase='';payload.confirm='';controls.forEach(c=>c.disabled=false);enforceRuntimeControls();}}));
refresh().catch(error=>status.textContent=error.message);
