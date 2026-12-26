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
      const activationProgress=$('activation-progress');if(activationProgress)activationProgress.textContent=String(reply.progress);
      const releaseProgress=$('release-progress');if(releaseProgress)releaseProgress.textContent=String(reply.progress);
      const log=$('setup-progress');
      if(log) log.textContent=state.progress.join('\n');
      return;
    }
    pending.delete(reply.id);
    reply.ok ? task.resolve(reply.data) : task.reject(new Error(reply.error));
  });
  const state = {step:1,orgId:'',branchId:'',kind:'INSTITUTION',mode:'LOCAL',customers:false,suppliers:false,ip:'127.0.0.1',endpoint:'',key:'',name:'',branch:'',city:'',owner:'',username:'owner',password:'',confirm:'',logo:'',logoName:'',busy:false,done:false,progress:[]};
  const seed={status:'UNAVAILABLE',selection:null,key:'',fingerprint:'',sha:'',verified:null,confirmed:false,result:null};
  const stageFile=()=>({token:'',name:'',sha:'',confirmed:false});
  const staged={rootKey:'',status:null,staff:'',grantIds:new Set(),username:'',request:null,preview:null,credential:null,binding:null,grant:null,physicalRequest:null,acceptance:null,exportStatus:'',
    files:{credential:stageFile(),binding:stageFile(),grant:stageFile(),acceptance:stageFile()},centralKey:'',centralFingerprint:''};
  const activation={centerKey:'',centerFingerprint:'',files:{topology:stageFile(),lease:stageFile()},review:null,confirmed:false,result:null};
  const release={ip:'',repair:false,review:null,confirmed:false,result:null};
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
    release.repair=status.branchReleaseRepair===true;release.ip=release.repair?String(status.branchReleaseIp||''):'';release.review=null;release.confirmed=false;release.result=null;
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
  const keyValid=v=>typeof v==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(v);
  const jsonArea=(id,title,value)=>`<label class="field"><span>${escape(title)}</span><textarea id="${id}" rows="5" dir="ltr" readonly style="width:100%;box-sizing:border-box;overflow-wrap:anywhere">${escape(typeof value==='string'?value:JSON.stringify(value,null,2))}</textarea></label><button type="button" class="btn" data-copy-area="${id}">تحديد النص للنسخ</button>`;
  function stageScope(value,partition=false){
    return value&&value.org===state.orgId&&value.node===state.result.node&&(partition?value.partition:value.branch)===state.branchId;
  }
  function stageInactive(value,stateName,partition=false){
    if(!stageScope(value,partition)||value.state!==stateName||value.write_authority!==false||value.replication_enabled!==false)throw Error('لم يتم إثبات بقاء صلاحيات الفرع معلقة.');
    return value;
  }
  function stagedStatus(value){
    if(!stageScope(value)||value.seed_sha256!==seed.result?.sha256||value.node_public_key!==state.result.public_key||!digestValid(value.root_key_sha256)||
       value.physical?.database_name!=='mrasim'||!/^[a-f0-9-]{36}$/.test(value.physical?.server_uuid)||!Array.isArray(value.staff)||
       value.staff.some(x=>!validPairId(x.id)||typeof x.display_name!=='string'||!Array.isArray(x.grants)||x.grants.some(g=>!validPairId(g.grant_id)||!validPairId(g.role_id)||typeof g.role_label!=='string')))
       throw Error('بيانات الفرع المحجوز غير مطابقة.');
    if(value.binding)stageInactive(value.binding,'STAGED',true);
    staged.status=value;staged.staff='';staged.grantIds.clear();staged.username='';staged.request=null;staged.preview=null;
    return value;
  }
  function stageField(id,label,value,type='text'){
    return `<label class="field"><span>${escape(label)}</span><input id="${id}" type="${type}" dir="ltr" autocomplete="off" value="${escape(value)}" ${state.busy?'disabled':''}></label>`;
  }
  function stagePicker(kind,title){
    const f=staged.files[kind];
    return `<button type="button" class="btn" id="${kind}-choose" ${state.busy?'disabled':''}>${title}</button><p id="${kind}-filename"><bdi>${escape(f.name||'لم يُختَر ملف')}</bdi></p>${stageField(kind+'-sha','بصمة الملف SHA-256 من المالك',f.sha)}`;
  }
  function stagedButton(id,label,disabled=false){return `<button type="button" class="btn primary" id="${id}" ${state.busy||disabled?'disabled':''}>${label}</button>`;}
  function stagedPanel(){
    let body=note('افتح هذه المرحلة بعد استيراد حزمة الفرع. جميع الحسابات والمرجعيات تظل معلقة؛ لا يوجد تسجيل دخول أو كتابة أو مزامنة.')+
      stageField('staged-root-key','مفتاح المؤسسة العام الموثوق نفسه المستخدم عند استيراد الحزمة',staged.rootKey)+stagedButton('staged-refresh','قراءة هوية القاعدة وطاقم الفرع المعلّق');
    if(!staged.status)return group('تهيئة الفرع المحجوز',body);
    const x=staged.status;
    const staff=x.staff.find(v=>v.id===staged.staff);
    body+=`<div id="staged-actions"><div id="staged-store">${pairs([['المؤسسة',x.org],['الفرع',x.branch],['الخادم',x.node],['MySQL UUID',x.physical.server_uuid],['اسم القاعدة',x.physical.database_name],['بصمة الحزمة',x.seed_sha256],['بصمة مفتاح المؤسسة',x.root_key_sha256]])}</div>`+
      jsonArea('staged-public-store','الهوية العامة للعرض فقط، استخدم الطلب الموقع للاعتماد',JSON.stringify({org:x.org,branch:x.branch,node:x.node,seed_sha256:x.seed_sha256,server_uuid:x.physical.server_uuid,database_name:x.physical.database_name,node_public_key:x.node_public_key,root_key_sha256:x.root_key_sha256}))+
      group('الطلب الموقع لهوية الخادم الفيزيائية',note('يوقّع الجهاز معرّف قاعدة البيانات الفعلية بمفتاحه المحلي. أرسل الملف وبصمته للمالك لإصدار ربط المرجعية، وليس معرّفًا مكتوبًا يدويًا.')+
        stagedButton('physical-binding-request','إنشاء طلب الربط الفيزيائي الموقع')+
        (staged.physicalRequest?`<div id="physical-request-result">${pairs([['MySQL UUID',staged.physicalRequest.summary.server_uuid],['قاعدة البيانات',staged.physicalRequest.summary.database_name],['بصمة الطلب',staged.physicalRequest.sha256],['اسم الملف',staged.physicalRequest.filename],['انتهاء الطلب',new Date(staged.physicalRequest.summary.expires_at*1000).toLocaleString('ar-YE')]])}</div>`+stagedButton('save-binding-request','حفظ ملف طلب الربط الموقع'):''));

    const options=x.staff.map(v=>`<option value="${escape(v.id)}" ${v.id===staged.staff?'selected':''}>${escape(v.display_name)} · ${escape(v.id)}</option>`).join('');
    const grants=staff?.grants.map(g=>`<label class="field"><span><input type="checkbox" data-staged-grant value="${escape(g.grant_id)}" ${staged.grantIds.has(g.grant_id)?'checked':''} ${state.busy?'disabled':''}> ${escape(g.role_label)} · ${escape(g.grant_id)}</span></label>`).join('')||'';
    body+=group('إعداد بيانات اعتماد موظف الفرع',note('اختر موظفًا مستوردًا مع تفويضاته وحدد اسم دخول محلي. أرسل الطلب العام الموقع إلى مالك المؤسسة، ثم استورد موافقته. لا تُرسل كلمة المرور.')+
      `<label class="field"><span>الموظف المعلق</span><select id="staged-staff" ${state.busy?'disabled':''}><option value="">اختر الموظف</option>${options}</select></label>`+grants+
      stageField('staged-username','اسم دخول محلي (3–64 رمزًا)',staged.username)+stagedButton('credential-prepare','إنشاء طلب تفويض عام موقع')+
      (staged.request?jsonArea('credential-request','الطلب العام الموقع لإرساله للمالك',staged.request.requestWire):'')+
      stagePicker('credential','اختيار موافقة إعداد اعتماد الموظف')+stagedButton('credential-inspect','معاينة التفويض الموقّع')+
      (staged.preview?`<div id="credential-preview">${pairs([['الموظف',staged.preview.user],['الاسم المحلي',staged.preview.username],['الأدوار',staged.preview.role_ids.join(', ')],['التفويضات',staged.preview.grant_ids.join(', ')],['بصمة الموافقة',staged.preview.authorization_sha256]])}</div>`+
        stageField('credential-password','كلمة مرور محلية جديدة','','password')+stageField('credential-confirm-password','تأكيد كلمة المرور','','password')+stagedButton('credential-stage','حفظ الاعتماد دون تفعيل الدخول'):'')+
      (staged.credential?`<div id="credential-result">${pairs([['الحالة','اعتماد محفوظ دون تفعيل الدخول'],['معرف الموظف',staged.credential.user],['معرف الاعتماد',staged.credential.credential_id]])}</div>`+note('احتفظ بملف موافقة إعداد الاعتماد الأصلي؛ ستحتاجه عند تسجيل قبول المنحة المحلية.'):''));
    body+=group('اعتماد ربط المرجعية الموقّعة',note('استلم حزمة المرجعية الموقعة من المالك. يثبت هذا الجهاز هويته على البيانات العامة المعتمدة دون تشغيلها.')+
      stagePicker('binding','اختيار حزمة ربط المرجعية')+
      `<label class="field"><span><input type="checkbox" id="binding-confirm" ${staged.files.binding.confirmed?'checked':''} ${state.busy?'disabled':''}> أؤكد تخزين الربط الموقّع كمرجعية معلقة فقط.</span></label>`+
      stagedButton('binding-stage','تسجيل الربط الموقّع دون تفعيل',!staged.files.binding.confirmed)+
      (staged.binding?jsonArea('binding-result','إيصال المرجعية العامة الموقع للمالك',staged.binding)+(digestValid(staged.binding.proofSha256)?pairs([['بصمة ملف الإثبات',staged.binding.proofSha256],['اسم الملف',staged.binding.proofFilename]])+stagedButton('save-binding-proof','حفظ ملف إثبات المرجعية الموقع'):''):x.binding?jsonArea('binding-result','المرجعية المحلية المعلقة',x.binding):''));
    body+=group('استيراد منحة المرجعية المعلقة',note('تتحقق المنحة من الربط المحلي وإقرار المركز الموقع. لا يثبت ذلك وحده عزل المركز فعليًا، ولا يمنح صلاحية الكتابة أو المزامنة.')+
      stagePicker('grant','اختيار حزمة المنحة الموقعة')+stageField('grant-central-key','مفتاح المركز العام من قناة مستقلة',staged.centralKey)+
      stageField('grant-central-fingerprint','بصمة مفتاح المركز SHA-256',staged.centralFingerprint)+
      `<label class="field"><span><input type="checkbox" id="grant-confirm" ${staged.files.grant.confirmed?'checked':''} ${state.busy?'disabled':''}> أؤكد تخزين المنحة دون أي تفعيل.</span></label>`+
      stagedButton('grant-stage','تسجيل المنحة الموقعة فقط',!staged.files.grant.confirmed||!x.binding)+
      (staged.grant?jsonArea('grant-result','نتيجة المنحة المعلقة',staged.grant):''))+
      group('تسجيل قبول المنحة محليًا',note('أعد اختيار ملف موافقة اعتماد الموظف الأصلي الموقع من المالك، باستخدام نفس بصمته. يسجل القبول المحلي إيصالًا عامًا موقعًا فقط، دون تسجيل الدخول أو تفعيل الكتابة أو المزامنة. استخدم مفتاح المركز وبصمته الموثوقين أعلاه.')+
        stagePicker('acceptance','اختيار موافقة اعتماد الموظف الأصلية')+
        `<label class="field"><span><input type="checkbox" id="acceptance-confirm" ${staged.files.acceptance.confirmed?'checked':''} ${state.busy?'disabled':''}> أؤكد تسجيل قبول المنحة المعلقة للموظف المحدد دون تفعيل التشغيل.</span></label>`+
        stagedButton('acceptance-stage','تسجيل القبول المحلي دون تفعيل',!staged.files.acceptance.confirmed||!x.binding)+
        stagedButton('acceptance-current','التحقق وإعادة حفظ إيصال قبول سابق',!x.binding)+
        (staged.acceptance?.summary?`<div id="acceptance-result">${pairs([['الحالة','قبول مسجل، التشغيل غير مفعّل'],['الموظف',staged.acceptance.summary.user],['معرف المنحة',staged.acceptance.summary.grant_id],['بصمة إيصال القبول',staged.acceptance.receiptSha256],['اسم الملف',staged.acceptance.receiptFilename],['الدخول والكتابة والمزامنة','غير مفعّلة']])}</div>`+stagedButton('save-acceptance','حفظ إيصال القبول الموقع للمالك'):staged.acceptance?.state==='NO_ACCEPTANCE'?note('لا يوجد قبول محلي مسجل بعد.'):'')+
        note('حفظ الإيصال لا يمنح ترخيص تشغيل. يلزم استكمال اعتماد التشغيل المنفصل لاحقًا.'))+
      `<div id="staged-export-status" role="status" aria-live="polite">${escape(staged.exportStatus)}</div></div>`;
    return group('تهيئة الفرع المحجوز',body);
  }
  function stagedPackage(kind){
    const f=staged.files[kind];
    if(!f.token||!digestValid(f.sha))throw Error('اختر الملف وأدخل بصمته SHA-256 كما وصلتك من المالك.');
    return {rootPublicKey:staged.rootKey,selectionToken:f.token,packageSha256:f.sha};
  }
  function stagedInvalidate(kind){
    if(kind==='credential'){
      staged.preview=null;$('credential-preview')?.remove();
      for(const id of ['credential-password','credential-confirm-password','credential-stage']){const c=$(id);if(c){if(c.type==='password')c.value='';c.disabled=true;}}
    }else{
      staged.files[kind].confirmed=false;const c=$(kind+'-confirm');if(c)c.checked=false;const b=$(kind+'-stage');if(b)b.disabled=true;
    }
  }
  function releaseInvalidate(){
    release.review=null;release.confirmed=false;$('release-review')?.remove();
    const check=$('release-confirm');if(check){check.checked=false;check.disabled=true;}
    const button=$('release-commit');if(button)button.disabled=true;
  }
  function activationInvalidate(){
    releaseInvalidate();activation.review=null;activation.confirmed=false;$('activation-review')?.remove();
    const checkbox=$('activation-confirm');if(checkbox){checkbox.checked=false;checkbox.disabled=true;}
    const button=$('activation-commit');if(button)button.disabled=true;
  }
  function activationPicker(kind,title){
    const file=activation.files[kind];
    return `<button type="button" class="btn" id="${kind}-choose" ${state.busy?'disabled':''}>${title}</button><p id="${kind}-filename"><bdi>${escape(file.name||'لم يُختَر ملف')}</bdi></p>${stageField(kind+'-sha','بصمة الملف SHA-256 المستقلة',file.sha)}`;
  }
  function activationScope(value){
    return value&&value.org===state.orgId&&value.partition===state.branchId&&value.node===state.result.node&&value.seed_sha256===seed.result?.sha256;
  }
  function activationPins(){
    if(!keyValid(staged.rootKey)||!keyValid(activation.centerKey)||!digestValid(activation.centerFingerprint))throw Error('أدخل مفتاح المؤسسة ومفتاح المركز العام وبصمته كما تم اعتمادها مستقلاً.');
    return {rootPublicKey:staged.rootKey,centralPublicKey:activation.centerKey,centralFingerprint:activation.centerFingerprint};
  }
  function activationPayload(){
    const t=activation.files.topology,l=activation.files.lease;
    if(!t.token||!l.token||!digestValid(t.sha)||!digestValid(l.sha))throw Error('اختر حزمة الطوبولوجيا والترخيص وأدخل بصمة SHA-256 المستقلة لكل ملف.');
    return {...activationPins(),topologyToken:t.token,topologySha256:t.sha,leaseToken:l.token,leaseSha256:l.sha};
  }
  function safeActivationResult(value){
    if(!activationScope(value)||value.state!=='LOCAL_ACTIVE'||value.write_authority!==true||value.replication_enabled!==false||value.session_created!==false||
       value.quarantine_retained!==true||value.service_started!==false||value.bootstrap_verified!==true||value.sender_bound!==true)throw Error('لم يتم إثبات تفعيل محلي محجوز مع مرجعية إرسال مربوطة.');
    return value;
  }
  function activationPanel(){
    const result=activation.result;
    const review=activation.review?`<div id="activation-review">${pairs([['الفرع',activation.review.partition],['الموظف المحدد',activation.review.user],['الأدوار',activation.review.role_ids.join(', ')],['التفويضات',activation.review.grant_ids.join(', ')],['معرّف الترخيص',activation.review.lease_id],['انتهاء الترخيص',new Date(activation.review.expires_at*1000).toLocaleString('ar-YE')],['عنوان المركز الموثوق',activation.review.endpoint],['بصمة الشهادة',activation.review.certificate_sha256],['بصمة ملف الطوبولوجيا',activation.review.topology_sha256],['بصمة ملف الترخيص',activation.review.lease_sha256]])}</div>`:'';
    let summary='';
    if(result?.state==='LOCAL_ACTIVE')summary=`<div id="activation-result" role="status">${pairs([['الحالة','تفعيل محلي مسجل؛ الخادم محجوز ولم يبدأ التشغيل'],['معرف الموظف المحدد',result.user],['انتهاء صلاحية الكتابة المحلية',new Date(result.expires_at*1000).toLocaleString('ar-YE')],['مرجعية الإرسال','تم التحقق من الربط دون تشغيل العامل'],['المزامنة والدخول','لم يتم تشغيلهما'],['ملفات الحجز','ما زالت موجودة']])}</div>`+note('لا تزال هناك خطوة نشر وتشغيل منفصلة والتحقق من المركز. لا تعتبر هذه النتيجة أن الخدمة جاهزة أو أن المزامنة بدأت.');
    else if(result?.state==='PREPARATION_PENDING')summary=note('توجد عملية تحضير محجوزة لم تكتمل. أعد اختيار نفس الملفين وبصمتيهما فقط؛ لا تستبدل المفتاح أو الهوية.');
    else if(result?.state==='NOT_PREPARED')summary=note('لم يتم إعداد التفعيل المحلي بعد.');
    return group('إعداد الترخيص المحلي المستقل (دون تشغيل الخدمة)',note('بعد تسجيل قبول المنحة، استلم ملفي الطوبولوجيا والترخيص الموقعين من مالك المؤسسة. يتحقق المعالج من الهوية والشهادة والصلاحية قبل أي تفعيل، ويبقى الخادم محجوزًا بعد تسجيل التفعيل.')+
      stageField('activation-center-key','مفتاح المركز العام المعتمد من قناة مستقلة',activation.centerKey)+
      stageField('activation-center-fingerprint','بصمة مفتاح المركز SHA-256',activation.centerFingerprint)+
      activationPicker('topology','اختيار حزمة الطوبولوجيا الموقعة')+activationPicker('lease','اختيار الترخيص المحلي الموقع')+
      stagedButton('activation-preflight','التحقق من الملفين قبل تسجيل التفعيل')+review+
      `<label class="field"><span><input type="checkbox" id="activation-confirm" ${activation.confirmed?'checked':''} ${!activation.review||state.busy?'disabled':''}> أوافق على تسجيل صلاحية الكتابة المحلية المحددة ضمن الترخيص. لا يبدأ النظام أو المزامنة الآن.</span></label>`+
      stagedButton('activation-commit','تسجيل التفعيل المحلي المحدد دون تشغيل',!activation.confirmed||!activation.review)+
      stagedButton('activation-status','التحقق من حالة التفعيل المحجوز')+`<div id="activation-progress" role="status" aria-live="polite"></div>`+summary);
  }
  function releaseAddresses(){return Array.isArray(environment?.branchReleaseAddresses)?environment.branchReleaseAddresses.filter(x=>typeof x==='string'&&/^(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)(?:[0-9]+\.)?[0-9]+\.[0-9]+$/.test(x)):[];}
  function releasePanel(){
    if(!release.repair&&activation.result?.state!=='LOCAL_ACTIVE'&&!release.result)return '';
    const review=release.review;
    const inputs=release.repair?stageField('staged-root-key','مفتاح المؤسسة العام المعتمد',staged.rootKey)+stageField('activation-center-key','مفتاح المركز العام المعتمد',activation.centerKey)+stageField('activation-center-fingerprint','بصمة مفتاح المركز SHA-256',activation.centerFingerprint):'';
    if(release.result)return group('تم نشر خادم الفرع المحلي',`<div id="release-result" role="status">${pairs([['المؤسسة',release.result.org_name],['الفرع',release.result.branch_name],['عنوان الشبكة المحلية',release.result.endpoint],['حالة التشغيل','الخادم المحلي وعامل المزامنة يعملان؛ الاتصال بالمركز ليس مثبتًا بعد.'],['الدخول','استخدم حساب الموظف الذي اعتمدته؛ لم يتم تسجيل دخول تلقائي.']])}</div><button type="button" class="btn primary" id="release-open">فتح واجهة تسجيل الدخول</button>`);
    return group(release.repair?'استئناف نشر الفرع المحجوز':'نشر خادم الفرع وتشغيله',note(release.repair?'تم العثور على سجل نشر غير مكتمل. تحقق من نفس الهوية والعنوان؛ لا تستبدل أي ملف.':'هذه خطوة مستقلة نهائية لبدء الخادم المحلي والاتصال عبر الشبكة. لا يتم إنشاء مالك أو تسجيل دخول تلقائيًا.')+inputs+
     `<label class="field"><span>عنوان IPv4 المحلي المعتمد من الجهاز</span><select id="release-ip" ${state.busy||release.repair?'disabled':''}><option value="">اختر عنوان الشبكة المحلية</option>${releaseAddresses().map(ip=>`<option value="${escape(ip)}" ${release.ip===ip?'selected':''}>${escape(ip)}</option>`).join('')}</select></label>`+
     stagedButton('release-preflight','التحقق من النشر الآمن')+
     (review?`<div id="release-review">${pairs([['المؤسسة',review.org_name],['الفرع',review.branch_name],['عنوان الشبكة',review.local_ip],['الموظف',review.user],['بصمة الترخيص',review.lease_sha256],['انتهاء الترخيص',new Date(review.expires_at*1000).toLocaleString('ar-YE')]])}</div>`:'')+
     `<label class="field"><span><input type="checkbox" id="release-confirm" ${release.confirmed?'checked':''} ${!review||state.busy?'disabled':''}> أوافق على إنهاء الحجز ونشر الخادم على هذا العنوان بعد التحقق الكامل.</span></label>`+
     stagedButton('release-commit','نشر الخادم المحلي وتشغيله',!review||!release.confirmed)+`<div id="release-progress" role="status" aria-live="polite"></div>`);
  }
  function seedPanel(){
    if(seed.status==='IMPORTED'&&release.repair)return releasePanel();
    if(seed.status==='IMPORTED')return group('تم استيراد بيانات الفرع الأولية',`<div id="seed-imported" role="status">${pairs([['حالة القاعدة','محجوزة وغير مفعّلة'],['بصمة الحزمة',seed.result?.sha256||'—'],['الكتابة والمزامنة','غير مفعّلة']])}</div>`+note('لا توجد صلاحية دخول أو تشغيل. يجب إكمال الاعتماد والمرجعية لاحقًا.'))+stagedPanel()+activationPanel()+releasePanel();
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
    if(control.id==='staged-root-key'){staged.rootKey=control.value;staged.status=null;staged.request=staged.preview=staged.credential=staged.binding=staged.grant=staged.physicalRequest=staged.acceptance=null;staged.exportStatus='';$('staged-actions')?.remove();activationInvalidate();activation.result=null;$('activation-result')?.remove();return;}
    if(control.id==='activation-center-key'||control.id==='activation-center-fingerprint'){
      activation[control.id==='activation-center-key'?'centerKey':'centerFingerprint']=control.value;activationInvalidate();return;
    }
    if(control.id==='topology-sha'||control.id==='lease-sha'){activation.files[control.id.split('-')[0]].sha=control.value;activationInvalidate();return;}
    if(control.id==='staged-username'){staged.username=control.value;return;}
    if(control.id==='grant-central-key'||control.id==='grant-central-fingerprint'){staged[control.id==='grant-central-key'?'centralKey':'centralFingerprint']=control.value;stagedInvalidate('grant');stagedInvalidate('acceptance');return;}
    const fileKind={'credential-sha':'credential','binding-sha':'binding','grant-sha':'grant','acceptance-sha':'acceptance'}[control.id];if(fileKind){staged.files[fileKind].sha=control.value;stagedInvalidate(fileKind);return;}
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
    if(control.id==='release-ip'){release.ip=control.value;releaseInvalidate();return;}
    if(control.id==='release-confirm'){release.confirmed=control.checked;$('release-commit').disabled=!release.confirmed||!release.review;return;}
    if(control.id==='activation-confirm'){activation.confirmed=control.checked;$('activation-commit').disabled=!activation.confirmed||!activation.review;return;}
    if(control.id?.startsWith('activation-')||control.id==='topology-sha'||control.id==='lease-sha')return;
    if(control.id==='staged-staff'){staged.staff=control.value;staged.grantIds.clear();staged.username='';staged.request=null;render();return;}
    if(control.hasAttribute('data-staged-grant')){if(control.checked)staged.grantIds.add(control.value);else staged.grantIds.delete(control.value);staged.request=null;return;}
    if(control.id==='binding-confirm'||control.id==='grant-confirm'||control.id==='acceptance-confirm'){const kind=control.id.split('-')[0];staged.files[kind].confirmed=control.checked;$(kind+'-stage').disabled=!control.checked||(['grant','acceptance'].includes(kind)&&!staged.status?.binding);return;}
    if(control.id?.startsWith('credential-')||control.id?.startsWith('binding-')||control.id?.startsWith('grant-')||control.id?.startsWith('staged-')||control.id?.startsWith('acceptance-'))return;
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
    const copier=event.target.closest('[data-copy-area]');if(copier){const c=$(copier.dataset.copyArea);if(c){c.focus();c.select();}return;}
    const releaseBtn=event.target.closest('#release-preflight,#release-commit,#release-open');
    if(releaseBtn&&!state.busy&&seed.status==='IMPORTED'){
      try{
        const action=releaseBtn.id;
        if(action==='release-open'){if(!release.result)throw Error('لم يكتمل النشر.');await request('open');return;}
        if(!release.repair&&activation.result?.state!=='LOCAL_ACTIVE')throw Error('تحقق من تفعيل الفرع المحلي أولاً.');
        if(!releaseAddresses().includes(release.ip))throw Error('اختر عنوان الشبكة الخاص الموجود على الجهاز.');
        const payload={...activationPins(),localIp:release.ip};
        if(action==='release-commit'){if(!release.review||!release.confirmed)throw Error('تحقق من النشر وأكد العملية أولاً.');payload.expectedLeaseSha256=release.review.lease_sha256;payload.confirmed=true;}
        state.busy=true;render();const result=await request(action,payload);
        if(!activationScope(result)||result.local_ip!==payload.localIp||typeof result.org_name!=='string'||typeof result.branch_name!=='string'||!digestValid(result.lease_sha256)||!result.bootstrap_verified||!result.sender_bound)throw Error('لم يتم إثبات مرجعية النشر لهذا الفرع.');
        if(action==='release-preflight'){
          if(result.state!=='RELEASE_READY'||result.quarantine_retained!==true||result.service_started!==false)throw Error('لم يتم إثبات جاهزية النشر المحجوز.');
          release.review=result;release.confirmed=false;
        }else{
          if(result.state!=='RELEASED'||result.lease_sha256!==payload.expectedLeaseSha256||result.quarantine_retained!==false||result.service_started!==true||result.worker_started!==true||result.endpoint!==`https://${payload.localIp}:43790/`||!keyValid(result.pin)||result.session_created!==false)throw Error('لم يتم إثبات اكتمال النشر والتشغيل.');
          release.result=result;release.review=null;release.confirmed=false;
        }
        state.busy=false;render();
      }catch(cause){state.busy=false;render();error(cause.message||'تعذر نشر الخادم الآمن.');$('error')?.scrollIntoView({block:'nearest'});}return;
    }
    const activationBtn=event.target.closest('#topology-choose,#lease-choose,#activation-preflight,#activation-commit,#activation-status');
    if(activationBtn&&!state.busy&&seed.status==='IMPORTED'){
      const action=activationBtn.id;
      try{
        let payload;
        if(action.endsWith('-choose'))payload={kind:action.split('-')[0]};
        else if(action==='activation-status')payload=activationPins();
        else{
          if(action==='activation-commit'&&(!activation.review||!activation.confirmed))throw Error('تحقق من الترخيص وأكد تسجيل التفعيل المحلي أولاً.');
          payload=activationPayload();if(action==='activation-commit')payload.confirmed=true;
        }
        state.busy=true;render();
        const result=await request(action.endsWith('-choose')?'choose-stage-package':action,payload);
        if(action.endsWith('-choose')){
          if(result?.selectionToken&&typeof result.fileName==='string'){activation.files[payload.kind]={...stageFile(),token:result.selectionToken,name:result.fileName};activationInvalidate();}
        }else if(action==='activation-preflight'){
          if(!activationScope(result)||result.state!=='LEASE_VERIFIED_FOR_ACTIVATION'||result.write_authority!==false||result.replication_enabled!==false||result.login_enabled!==false||
             result.topology_sha256!==payload.topologySha256||result.lease_sha256!==payload.leaseSha256||!Array.isArray(result.role_ids)||!Array.isArray(result.grant_ids))throw Error('لم يتم إثبات الترخيص والطوبولوجيا لهذا الفرع.');
          activation.review=result;activation.confirmed=false;
        }else if(action==='activation-status'&&['PREPARATION_PENDING','NOT_PREPARED'].includes(result?.state)){
          activation.result=result;
        }else{
          const checked=safeActivationResult(result);
          if(action==='activation-commit'&&(checked.topology_sha256!==payload.topologySha256||checked.lease_sha256!==payload.leaseSha256))throw Error('التفعيل المحجوز لا يطابق الملفين المحددين.');
          activation.result=checked;activation.review=null;activation.confirmed=false;
        }
        state.busy=false;render();
      }catch(cause){const wasBusy=state.busy;state.busy=false;if(wasBusy)render();error(cause.message||'تعذر التحقق أو تسجيل التفعيل المحلي. ما زال الخادم محجوزًا.');$('error')?.scrollIntoView({block:'nearest'});}
      return;
    }
    const stagedBtn=event.target.closest('#staged-refresh,#credential-prepare,#credential-choose,#credential-inspect,#credential-stage,#binding-choose,#binding-stage,#grant-choose,#grant-stage,#physical-binding-request,#save-binding-request,#save-binding-proof,#acceptance-choose,#acceptance-stage,#acceptance-current,#save-acceptance');
    if(stagedBtn&&!state.busy&&seed.status==='IMPORTED'){
      const action=stagedBtn.id;let payload=null;
      try{
        if(!keyValid(staged.rootKey))throw Error('أدخل مفتاح المؤسسة العام الموثوق المستخدم لاستيراد الحزمة.');
        if(action!=='staged-refresh'&&!staged.status)throw Error('اقرأ هوية القاعدة أولاً.');
        if(action==='staged-refresh'||action==='physical-binding-request')payload={rootPublicKey:staged.rootKey};
        else if(action.startsWith('save-'))payload={kind:action.slice(5)};
        else if(action==='acceptance-current'){
          if(!staged.status.binding||!keyValid(staged.centralKey)||!digestValid(staged.centralFingerprint))throw Error('أدخل مفتاح المركز العام وبصمته الموثوقين.');
          payload={rootPublicKey:staged.rootKey,centralPublicKey:staged.centralKey,centralFingerprint:staged.centralFingerprint};
        }
        else if(action==='credential-prepare'){
          const staff=staged.status.staff.find(x=>x.id===staged.staff);const grants=staff?.grants.filter(g=>staged.grantIds.has(g.grant_id))||[];
          if(!staff||!grants.length||!/^[a-z0-9][a-z0-9_.-]{2,63}$/.test(staged.username))throw Error('اختر الموظف والتفويضات وأدخل اسم الدخول المحلي.');
          payload={rootPublicKey:staged.rootKey,user:staff.id,roleIds:[...new Set(grants.map(g=>g.role_id))].sort(),grantIds:grants.map(g=>g.grant_id).sort(),username:staged.username};
        }else if(action.endsWith('-choose'))payload={kind:action.split('-')[0]};
        else if(action==='credential-inspect')payload=stagedPackage('credential');
        else if(action==='credential-stage'){
          if(!staged.preview)throw Error('عاين التفويض الموقّع أولاً.');
          const password=$('credential-password').value,confirm=$('credential-confirm-password').value,bytes=new TextEncoder().encode(password).length;
          if(bytes<12||bytes>72||password!==confirm)throw Error('كلمتا المرور غير متطابقتين أو الطول خارج 12–72 بايت.');
          payload={...stagedPackage('credential'),password,confirmPassword:confirm,confirmed:true};
          $('credential-password').value=$('credential-confirm-password').value='';
        }else{
          const kind=action.split('-')[0];if(!staged.files[kind].confirmed)throw Error('أكد التسجيل المعلق أولاً.');
          payload={...stagedPackage(kind),confirmed:true};
          if(kind==='grant'||kind==='acceptance'){if(!staged.status.binding||!keyValid(staged.centralKey)||!digestValid(staged.centralFingerprint))throw Error('يلزم ربط محلي معلق ومفتاح مركز موثوق وبصمته.');payload.centralPublicKey=staged.centralKey;payload.centralFingerprint=staged.centralFingerprint;}
        }
        state.busy=true;render();
        const command=action==='staged-refresh'?'staged-branch-status':action.startsWith('save-')?'save-stage-public':action.endsWith('-choose')?'choose-stage-package':action;
        const result=await request(command,payload);
        if(action==='staged-refresh')stagedStatus(result);
        else if(action==='physical-binding-request'){
          if(!stageScope(result?.summary)||result.summary.purpose!=='MRASIM_BRANCH_PHYSICAL_BINDING_REQUEST'||result.summary.server_uuid!==staged.status.physical.server_uuid||
             result.summary.database_name!==staged.status.physical.database_name||result.summary.seed_sha256!==seed.result.sha256||!digestValid(result.sha256))throw Error('طلب الربط لا يطابق الهوية الفعلية.');
          staged.physicalRequest=result;
        }else if(action.startsWith('save-')){
          if(result?.fileName&&digestValid(result.sha256))staged.exportStatus='تم حفظ '+result.fileName+' · SHA-256: '+result.sha256;
        }
        else if(action.endsWith('-choose')){
          const f=staged.files[payload.kind];if(result?.selectionToken&&typeof result.fileName==='string'){f.token=result.selectionToken;f.name=result.fileName;f.sha='';f.confirmed=false;if(payload.kind==='credential')staged.preview=null;}
        }else if(action==='credential-prepare'){
          if(!stageScope(result?.request)||result.request.user!==payload.user||result.request.seed_sha256!==seed.result.sha256||typeof result.requestWire!=='string')throw Error('طلب التفويض لا يطابق الموظف.');
          staged.request=result;
        }else if(action==='credential-inspect'){
          if(!stageScope(result)||result.state!=='AUTHORIZATION_READY'||result.login_enabled!==false||result.seed_sha256!==seed.result.sha256||result.authorization_sha256!==payload.packageSha256)throw Error('التفويض لا يطابق الفرع.');
          staged.preview=result;
        }else if(action==='credential-stage'){
          if(!stageScope(result)||result.state!=='CREDENTIAL_STAGED'||result.login_enabled!==false||result.user!==staged.preview.user||result.authorization_sha256!==payload.packageSha256)throw Error('لم يتم إثبات الاعتماد المعلق.');
          staged.credential=result;staged.preview=null;staged.request=null;staged.status.staff=staged.status.staff.filter(x=>x.id!==result.user);staged.staff='';staged.grantIds.clear();staged.username='';
        }else if(action==='binding-stage'){
          const summary=stageInactive(result?.summary,'STAGED',true);if(typeof result.bindingWire!=='string')throw Error('إيصال الربط غير صالح.');
          staged.binding=result;staged.status.binding=summary;staged.files.binding.confirmed=false;
        }else if(action==='acceptance-stage'||action==='acceptance-current'){
          if(result?.state==='NO_ACCEPTANCE'&&action==='acceptance-current')staged.acceptance=result;
          else{
            const summary=stageInactive(result?.summary,'ACTIVATION_RECORDED',true);
            if(summary.login_enabled!==false||summary.seed_sha256!==seed.result.sha256||!digestValid(result.receiptSha256)||
               (action==='acceptance-stage'&&summary.credential_authorization_sha256!==payload.packageSha256))throw Error('إيصال القبول لا يطابق الفرع والتفويض.');
            staged.acceptance=result;
          }
          staged.files.acceptance.confirmed=false;
        }else{
          staged.grant=stageInactive(result,'GRANT_STAGED',true);
          if(staged.grant.seed_sha256!==seed.result.sha256)throw Error('المنحة لا تطابق الحزمة المستوردة.');
          staged.files.grant.confirmed=false;
        }
        state.busy=false;render();
      }catch(cause){const wasBusy=state.busy;state.busy=false;if(wasBusy)render();error(cause.message||'تعذر إعداد الفرع المحجوز.');$('error')?.scrollIntoView({block:'nearest'});}
      finally{if(payload&&Object.hasOwn(payload,'password')){payload.password=payload.confirmPassword='';}}
      return;
    }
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
