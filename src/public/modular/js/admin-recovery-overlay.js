(function(){
  'use strict';
  const launch=document.getElementById('recovery48Launch');
  if(!launch)return;
  const adapter=window.MRASIM_SQL_ADAPTER;
  const dialog=document.createElement('dialog');
  dialog.className='modal-card recovery48-dialog';dialog.setAttribute('aria-label','استعادة الحسابات');
  dialog.innerHTML='<form class="modal-body"><h2>استعادة الحسابات</h2><p>تتحقق الإدارة من هوية الشخص قبل اعتماد طلبه. حساب المالك محمي.</p><label>رمز الطلب<textarea name="request" rows="5" dir="ltr" maxlength="24000" required></textarea></label><button type="submit" class="btn primary">عرض بيانات مقدم الطلب</button><p role="status"></p><label hidden data-confirm><input type="checkbox" name="confirmed"> تحققت من هوية مقدم الطلب خارج النظام</label><button type="button" data-approve hidden class="btn primary">إصدار رمز الاعتماد</button><label hidden data-result>رمز الاعتماد<textarea rows="5" dir="ltr" readonly></textarea></label><button type="button" data-keys class="btn">تصدير مفاتيح المنشأة العامة (المالك)</button><button type="button" data-close class="btn">إغلاق</button></form>';
  document.body.append(dialog);
  const form=dialog.querySelector('form'),status=dialog.querySelector('[role=status]'),request=form.elements.request,confirm=dialog.querySelector('[data-confirm]'),approve=dialog.querySelector('[data-approve]'),result=dialog.querySelector('[data-result]');
  let inspected='';
  function reset(){inspected='';confirm.hidden=approve.hidden=result.hidden=true;form.elements.confirmed.checked=false;status.textContent='';result.querySelector('textarea').value='';}
  async function call(action,data){return adapter.authAction(action,data);}
  adapter.fetchDb().then(db=>{launch.hidden=!(db.meta.permissions||[]).some(p=>p==='*'||p==='users');}).catch(()=>{launch.hidden=true;});
  launch.addEventListener('click',()=>{form.reset();reset();dialog.showModal();});
  dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());
  request.addEventListener('input',reset);
  form.addEventListener('submit',async e=>{e.preventDefault();reset();const wire=request.value.trim();try{
    const data=await call('auth.recoveryInspect',{request:wire});if(request.value.trim()!==wire)return;
    inspected=wire;status.textContent=[data.account_name,data.username,data.phone].filter(Boolean).join(' · ');confirm.hidden=approve.hidden=false;
  }catch(error){status.textContent=error.message;}});
  approve.addEventListener('click',async()=>{if(!form.elements.confirmed.checked||inspected!==request.value.trim())return;approve.disabled=true;
    try{const data=await call('auth.recoveryApprove',{request:inspected,confirm_identity:true});result.hidden=false;result.querySelector('textarea').value=data.approval;status.textContent='صدر رمز الاعتماد.';approve.hidden=confirm.hidden=true;}
    catch(error){status.textContent=error.message;}finally{approve.disabled=false;}});
  dialog.querySelector('[data-keys]').addEventListener('click',async()=>{try{
    const keys=await call('auth.recoveryKeys',{});const url=URL.createObjectURL(new Blob([JSON.stringify(keys,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download='mrasim-organization-recovery-public.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(error){status.textContent=error.message;}});
})();
