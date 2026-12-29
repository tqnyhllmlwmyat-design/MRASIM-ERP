(() => {
  'use strict';
  // The payment overlay uses Build47's guarded SQL account and verification commands.
  const launch=document.getElementById('payment48Launch');
  if(!launch)return;
  const adapter=window.MRASIM_SQL_ADAPTER;
  const dialog=document.createElement('dialog');
  dialog.id='mrasim-pay-modal';dialog.className='mp-box payment48-dialog';
  dialog.innerHTML='<header class="mp-head"><h2>حسابات الدفع والتحويلات</h2><button class="mp-close" type="button" data-close>إغلاق</button></header><div class="mp-body"><p role="status"></p><h3>حسابات الاستلام</h3><div class="mp-grid" data-accounts></div><form class="mp-form"><label>اسم الحساب<input required name="account_name" maxlength="180"></label><label>الفرع<input name="unit_id" required list="payment48-units"><datalist id="payment48-units"></datalist></label><fieldset><legend>العملة</legend><label><input type="radio" name="currency_code" value="YER-OLD" required> YER-OLD</label><label><input type="radio" name="currency_code" value="YER-NEW"> YER-NEW</label><label><input type="radio" name="currency_code" value="SAR"> SAR</label><label><input type="radio" name="currency_code" value="USD"> USD</label></fieldset><label>مرجع التحويل الظاهر للعميل<input name="display_reference" maxlength="120" required></label><button class="btn primary" type="submit">حفظ حساب الاستلام</button><button class="btn" type="button" data-new>حساب جديد</button></form><h3>عمليات بانتظار المطابقة</h3><div class="mp-grid" data-operations></div><p>تُرحّل العملية المحاسبية تلقائياً بعد مطابقة الإثبات واعتماده من مراجع مستقل. لا يتحقق النظام من حساب البنك الخارجي دون دليل معتمد.</p></div>';
  document.body.append(dialog);
  const form=dialog.querySelector('form'),status=dialog.querySelector('[role=status]');
  const accounts=dialog.querySelector('[data-accounts]'),operations=dialog.querySelector('[data-operations]');
  let editing=null;
  function message(s){status.textContent=s;}
  function card(target,title,detail){
    const node=document.createElement('article');node.className='mp-card';
    const h=document.createElement('h4');h.textContent=title;
    const p=document.createElement('p');p.textContent=detail;node.append(h,p);target.append(node);return node;
  }
  function reset(){editing=null;form.reset();for(const input of form.querySelectorAll('input'))input.disabled=false;}
  function btn(label,fn){const b=document.createElement('button');b.type='button';b.className='btn';b.textContent=label;b.addEventListener('click',fn);return b;}
  async function load(){
    const db=await adapter.fetchDb();const units=db.org_units||[];
    const list=form.querySelector('datalist');list.replaceChildren();
    for(const unit of units.filter(u=>u.unit_kind==='BRANCH'&&u.state==='ACTIVE')){const o=document.createElement('option');o.value=unit.id;o.label=unit.display_name;list.append(o);}
    accounts.replaceChildren();operations.replaceChildren();
    for(const a of (db.financial_accounts||[]).filter(a=>a.account_kind==='BANK')){
      const node=card(accounts,a.account_name,[a.currency_code,units.find(u=>u.id===a.unit_id)?.display_name,a.display_reference,a.state].filter(Boolean).join(' · '));
      node.append(btn('تعديل',()=>{reset();editing=a;form.elements.account_name.value=a.account_name;form.elements.unit_id.value=a.unit_id;form.elements.unit_id.disabled=true;form.elements.display_reference.value=a.display_reference||'';for(const input of form.querySelectorAll('[name=currency_code]')){input.checked=input.value===a.currency_code;input.disabled=true;}form.elements.account_name.focus();}));
    }
    for(const op of (db.financial_operations||[]).filter(o=>['PENDING_VERIFICATION','REQUIRES_REVIEW'].includes(o.state)&&o.channel==='BANK')){
      const node=card(operations,op.external_reference||op.id,[op.source_amount,op.source_currency,op.state].join(' · '));
      const input=document.createElement('input');input.placeholder='نتيجة المطابقة من كشف الحساب';input.maxLength=700;
      node.append(input,btn('مطابقة واعتماد',async()=>{try{
        if(!input.value.trim())throw new Error('دوّن نتيجة المطابقة الفعلية مع كشف الحساب.');
        await adapter.command('finance.verify',{decision:'verify',note:input.value,amount:op.source_amount,currency:op.source_currency,reference:op.external_reference},op.id,op.row_version);
        message('حُفظ قرار المطابقة وحدثت القيود عبر المحرك المالي.');await load();
      }catch(e){message(e.message);}}));
    }
  }
  adapter.fetchDb().then(db=>{launch.hidden=!(db.meta.permissions||[]).some(p=>p==='*'||p==='finance');}).catch(()=>{launch.hidden=true;});
  launch.addEventListener('click',async()=>{reset();dialog.showModal();try{await load();}catch(e){message(e.message);}});
  dialog.querySelector('[data-close]').addEventListener('click',()=>dialog.close());
  dialog.querySelector('[data-new]').addEventListener('click',reset);
  form.addEventListener('submit',async e=>{e.preventDefault();const values=Object.fromEntries(new FormData(form));
    try{await adapter.command('finance.account',{...values,account_kind:'BANK',...(editing?{unit_id:editing.unit_id,currency_code:editing.currency_code}:{}),state:editing?.state||'ACTIVE'},editing?.id,editing?.row_version);reset();message('تم حفظ الحساب في قاعدة البيانات.');await load();}catch(err){message(err.message);}
  });
})();
