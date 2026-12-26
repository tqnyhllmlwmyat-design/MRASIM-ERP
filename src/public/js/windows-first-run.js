'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const form = $('wizard');
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = name => `<svg class="ico" aria-hidden="true"><use href="#${name}"></use></svg>`;
  const pending = new Map();
  const bridge = window.chrome?.webview;
  const request = (command, payload) => new Promise((resolve,reject) => {
    if(!bridge) return reject(new Error('افتح معالج التهيئة من اختصار مراسيم على Windows.'));
    const id = crypto.randomUUID();
    pending.set(id,{resolve,reject});
    bridge.postMessage({id,command,payload});
  });
  bridge?.addEventListener('message', event => {
    if(event.data.notice){error(event.data.notice);return;}
    const reply = event.data, task = pending.get(reply.id);
    if(!task) return;
    if(reply.progress) {
      state.progress.push(String(reply.progress));
      if(state.progress.length>40) state.progress.shift();
      observeStage(reply.stage);
      const live=$('provision-status');
      if(live) live.innerHTML=stageBody();
      const seedProgress=$('seed-progress');if(seedProgress)seedProgress.textContent=String(reply.progress);
      const log=$('setup-progress');
      if(log) log.textContent=state.progress.join('\n');
      return;
    }
    pending.delete(reply.id);
    reply.ok ? task.resolve(reply.data) : task.reject(new Error(reply.error));
  });
  const state = {step:1,orgId:'',branchId:'',kind:'INSTITUTION',mode:'LOCAL',customers:false,suppliers:false,ip:'127.0.0.1',endpoint:'',key:'',name:'',branch:'',city:'',owner:'',username:'owner',password:'',confirm:'',logo:'',logoName:'',busy:false,done:false,progress:[]};
  const seed={status:'UNAVAILABLE',selection:null,key:'',fingerprint:'',sha:'',verified:null,confirmed:false,result:null};
  let run = null;
  let environment = null;
  let resuming = false;
  const digits = value => new Intl.NumberFormat('ar-YE').format(value);
  const steps = [['نوع التهيئة','المؤسسة وطريقة التشغيل'],['الاتصال','فحص المكونات والاتصال'],['الهوية والحساب','بيانات المنشأة والمالك'],['المراجعة والتهيئة','إنشاء بيئة المنشأة'],['الدخول الموحد','فتح النظام']];
  const modes = {LOCAL:'محلي / شبكة المنشأة',CLOUD:'سحابي',HYBRID:'محلي وسحابي'};
  const independent = () => state.kind === 'INDEPENDENT_BRANCH';
  const validPairId = value => /^[a-f0-9]{32}$/.test(value);
  const publicIdentity = value => {
    if (!value || Object.keys(value).sort().join(',')!=='branch,node,org,proof,public_key' ||
        ![value.org,value.branch,value.node].every(validPairId) || !/^[A-Za-z0-9+/]{43}=$/.test(value.public_key) || !/^[A-Za-z0-9+/]{86}==$/.test(value.proof)) throw Error('بيانات الهوية العامة غير صالحة.');
    return {org:value.org,branch:value.branch,node:value.node,public_key:value.public_key,proof:value.proof};
  };
  const remote = () => state.kind === 'BRANCH' || state.mode === 'CLOUD';
  const newCloud = () => state.kind === 'INSTITUTION' && state.mode === 'CLOUD';
  const identityRequired = () => !remote() || newCloud();
  const pairs = entries => `<dl class="review">${entries.map(([key,value])=>`<div><dt>${escape(key)}</dt><dd><bdi>${escape(value)}</bdi></dd></div>`).join('')}</dl>`;
  const note = text => `<div class="note">${icon('info')}<span>${escape(text)}</span></div>`;
  const group = (title,body) => `<section class="group"><h2>${escape(title)}</h2>${body}</section>`;
  function field(name,title,type='text') {
    return `<label class="field"><span>${escape(title)}</span><input name="${name}" type="${type}" value="${escape(state[name])}" ${['password','confirm','key','endpoint','username','orgId','branchId'].includes(name)?'dir="ltr"':''} ${state.busy?'disabled':''}></label>`;
  }
  function choice(name,value,title,description,glyph) {
    return `<label class="choice"><input type="radio" name="${name}" value="${value}" ${state[name]===value?'checked':''}><span class="choice-box"><span class="choice-top">${icon(glyph)}<i class="dot-radio"></i></span><strong>${title}</strong><small>${description}</small></span></label>`;
  }
  function details() {
    if(independent()) return [['نوع التهيئة','هوية خادم فرع مستقل فقط'],['معرف المؤسسة',state.orgId||'—'],['معرف الفرع',state.branchId||'—'],['الكتابة والمزامنة','غير مفعّلة']];
    const imported=remote()&&!newCloud();
    return [['نوع التهيئة',state.kind==='BRANCH'?'ربط جهاز فرع':'مؤسسة جديدة'],['طريقة التشغيل',modes[state.mode]],['المنشأة',state.name||(imported?'تُستورد من الخادم':'لم تحدد بعد')],['الفرع',state.branch||(imported?'يُستورد من الخادم':'لم يحدد بعد')],...(!remote()?[['المدينة',state.city||'—']]:[]),['بوابة العملاء',imported?'حسب إعدادات الخادم':state.customers?'مفعلة':'داخلي فقط'],['الموردون',imported?'حسب إعدادات الخادم':state.suppliers?'مفعلة':'تنفيذ داخلي']];
  }
  const digestValid=v=>/^[a-f0-9]{64}$/.test(v);
  function applySeedStatus(status){
    seed.status=['READY','QUARANTINED','IMPORTED','UNAVAILABLE'].includes(status.branchSeedState)?status.branchSeedState:'UNAVAILABLE';
    seed.result=seed.status==='IMPORTED'?status.branchSeedResult:null;
    seed.verified=null;seed.confirmed=false;
  }
  function seedRequest(){
    if(!seed.selection?.selectionToken||!/^[A-Za-z0-9+/]{43}=$/.test(seed.key)||!digestValid(seed.fingerprint)||!digestValid(seed.sha))throw Error('اختر الحزمة وأدخل المفتاح العام وبصمته وبصمة الحزمة SHA-256 كما وصلتك بشكل مستقل.');
    return {selectionToken:seed.selection.selectionToken,rootPublicKey:seed.key,rootFingerprint:seed.fingerprint,seedSha256:seed.sha};
  }
  function seedSummary(value,expected){
    const keys=['org_units','users','roles','role_permissions','role_grants'];
    if(!value||value.org!==state.orgId||value.branch!==state.branchId||value.recipient_node!==state.result.node||value.sha256!==expected.seedSha256||!Number.isInteger(value.expires_at)||!value.counts||Object.keys(value.counts).sort().join(',')!==keys.sort().join(',')||keys.some(k=>!Number.isInteger(value.counts[k])||value.counts[k]<0))throw Error('ملخص الحزمة لا يطابق هوية هذا الفرع.');
    return value;
  }
  function seedPanel(){
    if(seed.status==='IMPORTED')return group('تم استيراد بيانات الفرع الأولية',`<div id="seed-imported" role="status">${pairs([['حالة القاعدة','محجوزة وغير مفعّلة'],['بصمة الحزمة',seed.result?.sha256||'—'],['الكتابة والمزامنة','غير مفعّلة']])}</div>`+note('لا توجد صلاحية دخول أو تشغيل. يجب إكمال الاعتماد والمرجعية لاحقًا.'));
    if(seed.status==='QUARANTINED')return group('استيراد الفرع متوقف',note('مجلد بيانات الفرع محجوز بسبب محاولة إعداد غير مكتملة. احتفظ به ولا تعاود الاستيراد أو تشغيل النظام.'));
    if(seed.status!=='READY')return '';
    const disabled=state.busy?'disabled':'';
    const input=(id,title,value)=>`<label class="field"><span>${title}</span><input id="${id}" dir="ltr" autocomplete="off" value="${escape(value)}" ${disabled}></label>`;
    const review=seed.verified?`<div id="seed-review">${pairs([['بصمة الحزمة',seed.verified.sha256],['بصمة مفتاح المؤسسة',seed.fingerprint],['الوحدات',String(seed.verified.counts.org_units)],['المستخدمون المعلقون',String(seed.verified.counts.users)],['الأدوار المعطلة',String(seed.verified.counts.roles)],['التفويضات المعلقة',String(seed.verified.counts.role_grants)]])}</div>`:'';
    return group('استيراد حزمة تهيئة الفرع الجديد',note('استلم الحزمة المشفرة ومفتاح المؤسسة العام وبصمته وبصمة الحزمة من مالك المؤسسة عبر قناة موثوقة مستقلة. لا تستورد نسخة احتياطية أو بيانات فرع آخر.')+
      `<button type="button" class="btn" id="seed-choose" ${disabled}>اختيار حزمة الفرع</button><p id="seed-filename"><bdi>${escape(seed.selection?.fileName||'لم تُختَر حزمة')}</bdi></p><div class="fields">${input('seed-root-key','مفتاح المؤسسة العام (Base64)',seed.key)}${input('seed-root-fingerprint','بصمة المفتاح SHA-256',seed.fingerprint)}${input('seed-sha256','بصمة الحزمة SHA-256',seed.sha)}</div><button type="button" class="btn" id="seed-verify" ${disabled}>التحقق قبل إنشاء قاعدة البيانات</button><div id="seed-progress" role="status" aria-live="polite"></div>${review}<label class="field"><span><input id="seed-confirm" type="checkbox" ${seed.confirmed?'checked':''} ${!seed.verified||state.busy?'disabled':''}> أوافق على إنشاء قاعدة فرع جديدة معزولة دون تفعيل.</span></label><button type="button" class="btn primary" id="seed-import" ${!seed.verified||!seed.confirmed||state.busy?'disabled':''}>استيراد الحزمة إلى قاعدة جديدة غير مفعّلة</button>`);
  }
  function seedInvalidate(){
    seed.verified=null;seed.confirmed=false;
    $('seed-review')?.remove();
    if($('seed-confirm')){$('seed-confirm').checked=false;$('seed-confirm').disabled=true;}
    if($('seed-import'))$('seed-import').disabled=true;
  }
  function content() {
    if(independent() && state.step===2) return ['معرّفات الربط','اطلب المعرّفين العامّين من مالك المؤسسة على الخادم المركزي.',
      group('بيانات الربط العامة',`<div class="fields">${field('orgId','معرّف المؤسسة (32 رمزًا)')}${field('branchId','معرّف الفرع (32 رمزًا)')}</div>`)+note('لا يلزم اتصال بالخادم لإعداد الهوية ولا تُنشأ قاعدة بيانات.')];
    if(independent() && state.step===3) return ['حماية الهوية','سيُنشأ مفتاح خاص محلي لا يُعرض ولا يُرسل.',
      group('هوية هذا الجهاز',pairs(details()))+note('الهوية مرحلة تحضير فقط. لا يُمنح هذا الجهاز حق الكتابة أو تشغيل المزامنة.')];
    if(independent() && state.step===4) return ['راجع إعداد هوية الفرع','تحقق من المعرّفين قبل إنشاء الهوية الوحيدة المخصصة لهذا الجهاز.',
      group('مراجعة البيانات',pairs(details()))+note('لا يمكن استبدال هوية محفوظة. أرسل البيانات العامة الناتجة إلى مالك المؤسسة لاعتماد التسجيل.')];
    if(independent() && state.step===5) return ['تم إعداد هوية الفرع','انسخ بيانات الهوية العامة وأرسلها إلى مالك المؤسسة.',
      group('الهوية العامة فقط',`<label class="field"><span>بيانات JSON العامة الموقعة</span><textarea id="branch-public-identity" rows="6" dir="ltr" readonly style="width:100%;box-sizing:border-box;overflow-wrap:anywhere">${escape(JSON.stringify(state.result,null,2))}</textarea></label><button type="button" class="btn" id="select-branch-public">تحديد النص للنسخ</button>`)+note('الخادم غير مهيأ بعد. لا توجد صلاحية كتابة أو مزامنة. يلزم اعتماد مركزي ثم تهيئة مستقلة آمنة.')+seedPanel()];

    if(state.step===1) return ['ابدأ إعداد مراسيم','حدد المؤسسة وطريقة تشغيل النظام.',
      group('نوع التهيئة',`<div class="choices">${choice('kind','INSTITUTION','مؤسسة جديدة','تهيئة المنشأة والفرع الأول','building')}${choice('kind','BRANCH','ربط جهاز فرع','الاتصال بخادم معتمد باستخدام مفتاح ربط','network')}${environment?.branchPreparationEligible?choice('kind','INDEPENDENT_BRANCH','خادم فرع مستقل','إعداد الهوية العامة فقط (غير مفعل)','server'):''}</div>`)+
      (!independent()?group('طريقة التشغيل',`<div class="choices">${choice('mode','LOCAL','محلي','خادم المنشأة داخل الشبكة المحلية','monitor')}${choice('mode','CLOUD','سحابي','خادم HTTPS مجهز ومفتاح تهيئة أو ربط','cloud')}${choice('mode','HYBRID','محلي وسحابي','تهيئة محلية مع خطة اتصال سحابي','network')}</div>`):'')+
      (!independent()?(identityRequired()?group('الوحدات الاختيارية',`<div class="fields"><label class="field"><span><input type="checkbox" name="customers" ${state.customers?'checked':''}> تفعيل بوابة العملاء</span></label><label class="field"><span><input type="checkbox" name="suppliers" ${state.suppliers?'checked':''}> تفعيل الموردين</span></label></div>`):note('تستورد إعدادات المنشأة وصلاحياتها من الخادم.')):note('لا تُنشأ مؤسسة جديدة ولا تُفعّل بوابات أو خدمات على هذا الخادم.'))+
      (!independent()&&state.mode==='HYBRID'?note('يبقى اعتماد الحجوزات لدى مرجع الكتابة المعتمد؛ اختيار الهجين لا يمنح خادمين صلاحية تأكيد حجوزات مستقلة.'): '')];
    if(state.step===2) return ['اتصال الخادم','تحقق من مكونات التشغيل واختر عنوان الاتصال.',
      group('مكونات الجهاز',pairs([['Windows',environment?.windows||'—'],['PowerShell',environment?.powershell||'—'],['المكونات المحلية',environment?.runtimeReady?'جاهزة':'غير جاهزة']]))+
      (!remote()?group('الشبكة المحلية',`<label class="field"><span>عنوان هذا الجهاز</span><select name="ip">${(environment?.addresses||['127.0.0.1']).map(ip=>`<option ${ip===state.ip?'selected':''}>${escape(ip)}</option>`).join('')}</select></label>`):'')+
      (remote()||state.mode==='HYBRID'?group('الخادم السحابي',`<div class="fields">${field('endpoint','رابط مراسيم HTTPS','url')}${remote()?field('key',newCloud()?'مفتاح تهيئة المؤسسة السحابية':'مفتاح الربط أحادي الاستخدام','password'):''}</div>`):'')+
      note(newCloud()?'يجب تجهيز الخادم السحابي وإصدار مفتاح التهيئة فيه مسبقًا.':remote()?'الربط يضيف جهاز اتصال بالخادم المعتمد، ولا ينشئ مرجع كتابة مستقلًا.':'ستنشأ البيانات على خادم المنشأة المحلي.')];
    if(state.step===3) return ['هوية المنشأة وحساب الإدارة','أدخل بيانات منشأتك وحساب المالك.',identityRequired()?
      group('هوية المنشأة',`<div class="fields">${field('name','اسم المنشأة')}${field('branch','اسم الفرع الأول')}${!remote()?field('city','المدينة'):''}${!remote()?`<label class="field"><span>شعار المنشأة — اختياري</span><input name="logoFile" type="file" accept="image/png,image/jpeg"><small>${escape(state.logoName||'PNG أو JPEG حتى 500 كيلوبايت')}</small></label>`:''}</div>`)+
      group('حساب المالك',`<div class="fields">${field('owner','اسم المالك')}${field('username','اسم المستخدم')}${field('password','كلمة المرور المؤقتة','password')}${field('confirm','تأكيد كلمة المرور','password')}</div>`):
      group('هوية المؤسسة',note('يتم استيراد اسم المؤسسة والفرع من الخادم بعد التحقق من مفتاح الربط. سجّل الدخول لاحقًا بحساب مفوض.'))];
    if(state.step===4) {
      const reviewed=group('ملخص الإعداد',pairs([...details(),['اسم المستخدم',identityRequired()?state.username:'حساب مفوض على الخادم'],['عنوان الخادم',state.endpoint||'خادم المنشأة المحلي'],['الشعار',state.logoName||'شعار مراسيم الافتراضي']]));
      return run ? ['تهيئة النظام','تابع العمليات التي ينفذها مراسيم الآن.',stagePanel()] :
        ['راجع الإعداد قبل التشغيل','تبدأ التهيئة عند الضغط على الزر.',reviewed+note('ستُنشأ بيانات المنشأة وحسابها. لن تستبدل بيانات قائمة.')];
    }
    return ['اكتملت التهيئة','مراسيم جاهز للتشغيل.',group('النتيجة',pairs([...details(),['تطبيق Android',state.result?.apk||'متاح على الخادم المعتمد']]))+note('افتح تسجيل الدخول. سيُطلب تغيير كلمة المرور المؤقتة عند أول دخول للمالك.')+(run?`<details class="setup-final-details"><summary>عرض مراحل التهيئة المكتملة</summary>${stagePanel()}</details>`:'')];
  }
  function stagePlan(){
    return remote() ? [['prepare','تجهيز مساحة العمل'],['link',newCloud()?'تهيئة المؤسسة والتحقق من الخادم':'التحقق من الخادم ومفتاح الربط'],['save-link','حفظ إعدادات الربط']] :
      [['prepare','تجهيز وتأمين بيانات المنشأة'],['database','تشغيل قاعدة البيانات المحلية'],['identity','إنشاء الجداول وهوية المؤسسة'],['server','تشغيل خادم مراسيم'],['android','تجهيز تطبيق Android']];
  }
  function observeStage(id){
    if(!run || run.finished || run.failed) return;
    const index=run.plan.findIndex(([key])=>key===id);
    if(index<0 || index<=run.current) return;
    if(run.current>=0) run.status[run.current]='done';
    for(let i=run.current+1;i<index;i++) run.status[i]='skipped';
    run.current=index;run.status[index]='active';
  }
  function finishStages(){
    if(!run) return;
    if(run.current>=0) run.status[run.current]='done';
    run.status=run.status.map(value=>value==='waiting'?'skipped':value);
    run.finished=true;
  }
  function stageBody(){
    if(!run) return '';
    const done=run.status.filter(value=>value==='done').length, skipped=run.status.filter(value=>value==='skipped').length;
    const name=run.plan[run.current]?.[1]||'التحقق الأولي';
    const title=run.finished?'اكتملت التهيئة':run.failed?'توقفت التهيئة عند: '+name:'جارٍ التنفيذ: '+name;
    const names={active:'جارٍ التنفيذ',done:'اكتملت',waiting:'بانتظار التنفيذ',skipped:'غير مطلوبة في هذه المحاولة',failed:'توقفت هنا'};
    return `<div role="status" aria-live="polite"><strong>${escape(title)}</strong><p>اكتملت ${digits(done)} من ${digits(run.plan.length)} مراحل${skipped?' · غير مطلوبة: '+digits(skipped):''}</p></div><progress aria-label="تقدّم تهيئة النظام" max="${run.plan.length}" value="${run.finished?run.plan.length:Math.min(done+skipped,run.plan.length-1)}"></progress><ol>${run.plan.map(([,label],i)=>`<li data-phase="${run.status[i]}"><span>${escape(label)}</span><strong>${names[run.status[i]]}</strong></li>`).join('')}</ol>`;
  }
  function stagePanel(){
    return run?`<section class="setup-progress-card" aria-label="مراحل التهيئة"><div id="provision-status">${stageBody()}</div><details><summary>تفاصيل التنفيذ</summary><pre id="setup-progress">${escape(state.progress.join('\n'))}</pre></details></section>`:'';
  }
  function render() {
    const visibleSteps=independent()?[['نوع التهيئة','خادم فرع مستقل'],['معرّفات الربط','المؤسسة والفرع'],['حماية الهوية','مفتاح محلي خاص'],['المراجعة','إعداد الهوية'],['البيانات العامة','نسخ هوية الفرع']]:steps;
    $('steps').innerHTML=visibleSteps.map(([title,description],i)=>`<li><button type="button" class="step-link ${i+1<state.step?'done':''}" ${i+1===state.step?'aria-current="step"':''} disabled><span class="num">${digits(i+1)}</span><span><strong>${title}</strong><small>${description}</small></span></button></li>`).join('');
    $('progress-caption').textContent=`${digits(state.step)} من ٥`;
    $('progress-fill').style.width=`${state.step*20}%`;
    $('progress').setAttribute('aria-valuenow',state.step);
    const [title,description,body]=content();
    form.dataset.step=state.step;
    form.dataset.execution=String(state.step===4 && !!run);
    form.innerHTML=`<header class="headline"><span class="headline-mark">${icon('settings')}</span><div><h1 id="title" tabindex="-1">${title}</h1><p>${description}</p></div></header><div class="columns"><div class="form-area"><div class="error" id="error" role="alert" hidden></div>${body}</div><aside class="summary"><div class="summary-panel"><h2>ملخص الإعداد</h2><div id="setup-summary">${pairs(details())}</div></div>${note(independent()?'تُحفظ الهوية الخاصة محليًا في مجلد محمي، ولا تُنشأ قاعدة بيانات.':'تحفظ بيانات التشغيل في قاعدة بيانات المنشأة.')}</aside></div>`;
    $('footer').innerHTML=`<span class="footer-status">${state.busy?(independent()?'جارٍ إعداد الهوية…':'جارٍ التهيئة…'):`الخطوة ${digits(state.step)} من ٥`}</span><div class="actions">${state.step>1&&!state.busy&&!state.done?'<button class="btn" type="button" data-back>رجوع</button>':''}<button type="submit" form="wizard" class="btn primary" ${independent()&&state.step===5?'hidden':''} ${state.busy?'disabled':''}>${state.step===4?(independent()?'إعداد الهوية':'تهيئة النظام'):state.step===5?'فتح تسجيل الدخول':'متابعة'}</button></div>`;
    const locked = new Set(['kind','mode','customers','suppliers','name','branch','city','owner','username','logoFile']);
    form.querySelectorAll('input,select').forEach(control=>control.disabled=state.busy||(resuming&&locked.has(control.name)));
  }
  function error(message){$('error').hidden=false;$('error').textContent=message;}
  form.addEventListener('input',event=>{
    const control=event.target;
    const key={'seed-root-key':'key','seed-root-fingerprint':'fingerprint','seed-sha256':'sha'}[control.id];
    if(key){seed[key]=control.value;seedInvalidate();return;}
    if(Object.hasOwn(state,control.name)&&control.type!=='file'){
      state[control.name]=control.type==='checkbox'?control.checked:control.value;
      const summary=$('setup-summary');
      if(summary && ['name','branch','city','orgId','branchId'].includes(control.name)) summary.innerHTML=pairs(details());
    }
  });
  form.addEventListener('change',async event=>{
    const control=event.target;
    if(control.id==='seed-confirm'){seed.confirmed=control.checked;if($('seed-import'))$('seed-import').disabled=!seed.confirmed||!seed.verified;return;}
    if(control.id?.startsWith('seed-'))return;
    if(control.type==='radio'||control.type==='checkbox'){state[control.name]=control.type==='checkbox'?control.checked:control.value;render();}
    if(control.name==='logoFile'&&control.files[0]){
      const file=control.files[0];
      if(file.size>500000||!['image/png','image/jpeg'].includes(file.type)){error('اختر صورة PNG أو JPEG حتى 500 كيلوبايت.');return;}
      const reader=new FileReader();reader.onload=()=>{state.logo=reader.result;state.logoName=file.name;render();};reader.readAsDataURL(file);
    }
  });
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(state.busy)return;
    try {
      if(independent()){
        if(state.step===5)return;
        if(!environment?.branchPreparationEligible)throw Error('هذا الجهاز غير مؤهل لإعداد هوية جديدة.');
        if(state.step===2&&(!validPairId(state.orgId)||!validPairId(state.branchId)))throw Error('أدخل معرّفي المؤسسة والفرع: 32 رمزًا سداسيًا عشريًا صغيرًا لكل منهما.');
        if(state.step<4){state.step++;render();return;}
        state.busy=true;render();
        const result=publicIdentity(await request('prepare-branch',{orgId:state.orgId,branchId:state.branchId}));
        if(result.org!==state.orgId||result.branch!==state.branchId)throw Error('الهوية الواردة لا تطابق معرّفات الربط.');
        state.result=result;state.done=true;state.step=5;environment.branchPreparationEligible=false;seed.status='READY';
        state.busy=false;render();return;
      }
      if(state.step===5){await request('open');return;}
      if(state.step===2){
        if(!environment?.runtimeReady)throw Error('أعد تشغيل المثبت لتجهيز مكونات التشغيل المحلية.');
        if(remote()||state.mode==='HYBRID'){
          const url=new URL(state.endpoint);
          if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('أدخل رابط HTTPS صالحًا دون بيانات دخول.');
        }
        if(remote()&&!/^[a-f0-9]{64}$/i.test(state.key))throw Error('أدخل مفتاح الربط المكوّن من 64 رمزًا.');
      }
      if(state.step===3&&identityRequired()){
        if(!state.name.trim()||!state.branch.trim()||!state.owner.trim())throw Error('أكمل بيانات المؤسسة والفرع والمالك.');
        if(!/^[a-z0-9][a-z0-9_.-]{2,63}$/i.test(state.username))throw Error('اسم المستخدم غير صالح.');
        const bytes=new TextEncoder().encode(state.password).length;
        if(bytes<12||bytes>72||state.password!==state.confirm)throw Error('أدخل كلمتي مرور متطابقتين بطول 12–72 بايت.');
      }
      if(state.step<4){state.step++;render();return;}
      const plan=stagePlan();run={plan,status:plan.map(()=> 'waiting'),current:-1,finished:false,failed:false};
      state.busy=true;state.progress=[];render();
      const {step,busy,done,progress,logoName,result,...payload}=state;
      state.result=await request('provision',{...payload,logo:remote()?'':payload.logo,cloudNew:newCloud()});
      if(state.result.name)state.name=String(state.result.name);
      if(state.result.branch)state.branch=String(state.result.branch);
      finishStages();state.password=state.confirm=state.key='';state.done=true;state.step=5;
    }catch(cause){if(state.step===4 && run && state.busy){run.failed=true;if(run.current>=0)run.status[run.current]='failed';}state.busy=false;render();error(cause.message||'تعذر إتمام التهيئة. أعد المحاولة.');return;}
    state.busy=false;render();
  });
  document.addEventListener('click',async event=>{
    const seedButton=event.target.closest('#seed-choose,#seed-verify,#seed-import');
    if(seedButton&&!state.busy&&independent()&&seed.status==='READY'){
      const action=seedButton.id;
      try{
        if(action==='seed-import'&&(!seed.verified||!seed.confirmed))throw Error('تحقق من الحزمة وأكد إنشاء قاعدة الفرع المعزولة.');
        const payload=action==='seed-choose'?null:seedRequest();
        state.busy=true;render();
        if(action==='seed-choose'){
          const selected=await request('choose-branch-seed');
          if(selected?.selectionToken&&typeof selected.fileName==='string'){seed.selection=selected;seed.verified=null;seed.confirmed=false;}
        }else if(action==='seed-verify'){
          seed.verified=null;seed.confirmed=false;
          seed.verified=seedSummary(await request('preflight-branch-seed',payload),payload);
        }else{
          const result=seedSummary(await request('import-branch-seed',{...payload,confirmed:true}),payload);
          if(result.state!=='IMPORTED'||result.write_authority!==false||result.replication_enabled!==false)throw Error('لم يتم إثبات الاستيراد المحجوز.');
          seed.status='IMPORTED';seed.result=result;seed.verified=null;seed.confirmed=false;
        }
      }catch(cause){
        if(action==='seed-import'){
          try{applySeedStatus(await request('status'));}catch{seed.status='QUARANTINED';}
        }
        state.busy=false;render();error(cause.message||'تعذر إتمام استيراد الفرع.');return;
      }
      state.busy=false;render();return;
    }
    if(event.target.closest('[data-back]')&&!state.busy){state.step--;render();}
    if(event.target.closest('#select-branch-public')){$('branch-public-identity').focus();$('branch-public-identity').select();}
    if(event.target.closest('#help-button'))$('help-dialog').showModal();
  });
  $('install-copy').textContent='تحقق من مكونات Windows، ثم أنشئ منشأتك وحساب المالك.';
  $('help-dialog').querySelector('p').textContent='أكمل الخطوات الخمس لتهيئة المنشأة. تتطلب السحابة والربط خادم HTTPS مجهزًا ومفتاحًا صادرًا منه. لا تغلق النافذة أثناء التهيئة.';
  $('install-next').addEventListener('click',async()=>{
    const button=$('install-next');button.disabled=true;
    try {
      environment=await request('status');
      if(environment.configured){await request('open');return;}
      if(!environment.runtimeReady)throw Error('مكونات التشغيل غير جاهزة. أعد تشغيل مثبت مراسيم.');
      if(environment.preparedBranchIdentity){
        applySeedStatus(environment);
        const result=publicIdentity(environment.preparedBranchIdentity);
        state.kind='INDEPENDENT_BRANCH';state.orgId=result.org;state.branchId=result.branch;state.result=result;state.done=true;state.step=5;
        $('install').hidden=true;$('setup-app').hidden=false;render();return;
      }
      if(environment.branchPreparationBlocked)throw Error('إعداد هوية فرع محفوظ وغير مكتمل. احتفظ بالملفات واتصل بالمسؤول.');
      if(environment.prior){
        resuming=true;
        const prior=environment.prior;
        for(const key of ['kind','mode','name','branch','city','owner','username','endpoint','ip'])if(prior[key]!=null)state[key]=prior[key];
        state.customers=!!prior.customers;state.suppliers=!!prior.suppliers;
        if(prior.logo)state.logoName='الشعار المحفوظ من التهيئة السابقة';
      }
      if(!environment.addresses.includes(state.ip))state.ip=environment.addresses[0];
      $('install').hidden=true;$('setup-app').hidden=false;render();
    }catch(cause){$('install-error').hidden=false;$('install-error').textContent=cause.message;}
    finally{button.disabled=false;}
  });
  render();
})();
