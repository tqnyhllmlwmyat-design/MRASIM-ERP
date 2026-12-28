/* MRASIM ERP Build 47 — First-Run Setup Wizard (Desktop v3.0, CSP-compliant external module) */
"use strict";
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

function freshState(){
  return {
    step: 1,
    kind: "INSTITUTION",
    mode: "LOCAL",
    ip: "127.0.0.1",
    manualIp: "",
    endpoint: "",
    key: "",
    orgId: "",
    branchId: "",
    name: "",
    branch: "",
    city: "",
    owner: "",
    username: "owner",
    password: "",
    confirm: "",
    logoName: "",
    logoData: "",
    customers: false,
    suppliers: false,
    run: null,
    failDemo: false,
    login: false,
    errorMsg: "",
    ipMenuOpen: false
  };
}
let state = freshState();
let simTimer = null;

const stepsMeta = [
  ["التثبيت وبيئة التشغيل", "نوع التثبيت · البيئة · الاتصال"],
  ["المؤسسة وحساب المالك", "الهوية · البوابات · الحساب"],
  ["المراجعة والتهيئة", "مراجعة · تنفيذ · دخول"]
];
const kindNames = {
  INSTITUTION: "مؤسسة جديدة",
  BRANCH: "ربط جهاز فرع",
  INDEPENDENT_BRANCH: "خادم فرع مستقل"
};
const modeNames = {
  LOCAL: "محلي / شبكة داخلية",
  CLOUD: "سحابي",
  HYBRID: "محلي وسحابي"
};
const ipChoices = [
  { val: "192.168.1.100", label: "الشبكة المحلية (LAN)", badge: "موصى به" },
  { val: "10.0.0.8", label: "شبكة فرعية داخلية", badge: "داخلي" },
  { val: "127.0.0.1", label: "الجهاز الحالي فقط", badge: "محلي مغلق" },
  { val: "manual", label: "إدخال عنوان IPv4 يدويًا", badge: "مخصص" }
];

const independent = () => state.kind === "INDEPENDENT_BRANCH";
const remote = () => !independent() && (state.kind === "BRANCH" || state.mode === "CLOUD");
const newCloud = () => state.kind === "INSTITUTION" && state.mode === "CLOUD";
const identity = () => !independent() && (!remote() || newCloud());
const currentIp = () => state.ip === "manual" ? state.manualIp : state.ip;

const icons = {
  building: '<path d="M3 21V7l9-4 9 4v14M7 10h2m-2 4h2m6-4h2m-2 4h2m-7 7v-4h4v4M2 21h20"/>',
  network: '<rect x="3" y="3" width="7" height="6" rx="1"/><rect x="14" y="15" width="7" height="6" rx="1"/><path d="M6.5 9v4h11v2"/>',
  server: '<rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 7.5h.1M7 16.5h.1m5-9h5m-5 9h5"/>',
  monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  cloud: '<path d="M7 19h12a4 4 0 0 0 0-8h-1a6 6 0 0 0-11.6-1.7A4.9 4.9 0 0 0 7 19z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7h.01"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1"/><path d="m3 17 5-5 4 4 3-3 6 6"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
  alert: '<path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/>'
};
const ico = n => '<svg aria-hidden="true" viewBox="0 0 24 24">' + icons[n] + '</svg>';

function noteHtml(text, warning = false){
  return '<div class="note' + (warning ? ' warning' : '') + '">' + ico(warning ? 'alert' : 'info') + '<span>' + esc(text) + '</span></div>';
}
function sectionHtml(num, title, body, sub = ""){
  return '<section class="section-card">' +
    '<div class="section-head"><div class="section-head-title"><span class="sec-badge">' + esc(num) + '</span><h2>' + esc(title) + '</h2></div>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
    '<div class="section-body">' + body + '</div></section>';
}
function choiceHtml(group, value, title, desc, glyph){
  return '<label class="choice"><input type="radio" name="' + group + '" value="' + value + '" ' + (state[group] === value ? 'checked' : '') + '>' +
    '<span class="choice-card"><span class="choice-top"><span class="choice-ico">' + ico(glyph) + '</span><i class="radio-dot"></i></span>' +
    '<strong>' + esc(title) + '</strong><small>' + esc(desc) + '</small></span></label>';
}
function fieldHtml(name, label, opt = {}){
  const type = opt.type || "text";
  const isPass = type === "password";
  let meta = "";
  if (name === "password" && state.password) {
    const bytes = new TextEncoder().encode(state.password).length;
    const ok = bytes >= 12 && bytes <= 72;
    meta = '<span class="field-meta ' + (ok ? 'ok' : 'bad') + '" id="meta-password">' + bytes + ' / 72 بايت</span>';
  } else if (name === "confirm" && state.confirm) {
    const match = state.password === state.confirm;
    meta = '<span class="field-meta ' + (match ? 'ok' : 'bad') + '" id="meta-confirm">' + (match ? 'متطابقة' : 'غير متطابقة') + '</span>';
  }
  return '<label class="field ' + (opt.full ? 'full' : '') + '">' +
    '<span class="field-label"><span>' + esc(label) + (opt.required ? ' <span class="req">*</span>' : '') + '</span>' + meta + '</span>' +
    (isPass ? '<span class="password-wrap">' : '') +
    '<input name="' + name + '" id="input-' + name + '" type="' + type + '" ' +
    (opt.ltr ? 'dir="ltr"' : '') + ' value="' + esc(state[name]) + '" placeholder="' + esc(opt.placeholder || "") + '" ' +
    (opt.required ? 'required' : '') + ' autocomplete="off" ' + (opt.max ? 'maxlength="' + opt.max + '"' : '') + '>' +
    (isPass ? '<button type="button" class="reveal-btn" data-reveal="' + name + '" aria-label="إظهار أو إخفاء">إظهار</button></span>' : '') +
    (opt.hint ? '<span class="field-hint">' + esc(opt.hint) + '</span>' : '') +
    '</label>';
}
function toggleHtml(name, title, desc){
  return '<div class="toggle-row"><div><strong>' + esc(title) + '</strong><small>' + esc(desc) + '</small></div>' +
    '<label class="switch"><input name="' + name + '" type="checkbox" aria-label="' + esc(title) + '" ' + (state[name] ? 'checked' : '') + '><span class="switch-track"></span></label></div>';
}

function customIpDropdown(){
  const cur = ipChoices.find(c => c.val === state.ip) || ipChoices[0];
  return '<div class="field">' +
    '<span class="field-label"><span>عنوان IPv4 المحلي <span class="req">*</span></span><span class="field-meta">قائمة مخصصة</span></span>' +
    '<div class="custom-select' + (state.ipMenuOpen ? ' open' : '') + '" id="ip-select">' +
      '<button type="button" class="cs-trigger" id="ip-trigger" aria-haspopup="listbox" aria-expanded="' + (state.ipMenuOpen ? 'true' : 'false') + '">' +
        '<span class="cs-val"><code>' + esc(cur.val === "manual" ? (state.manualIp || "إدخال يدوي") : cur.val) + '</code><span>' + esc(cur.label) + '</span></span>' +
        '<span class="cs-chevron">' + ico('chev') + '</span>' +
      '</button>' +
      '<div class="cs-menu" role="listbox" id="ip-menu">' +
        ipChoices.map(c =>
          '<button type="button" class="cs-opt' + (state.ip === c.val ? ' selected' : '') + '" role="option" data-ip-val="' + esc(c.val) + '">' +
            '<span class="cs-opt-main"><code>' + esc(c.val === "manual" ? "يدوي" : c.val) + '</code><small>' + esc(c.label) + '</small></span>' +
            '<small>' + esc(c.badge) + '</small>' +
          '</button>'
        ).join("") +
      '</div>' +
    '</div>' +
    '<span class="field-hint">اختر أحد عناوين الشبكة المتاحة على هذا الجهاز.</span>' +
  '</div>' +
  (state.ip === "manual" ? fieldHtml("manualIp", "عنوان IPv4 اليدوي", { ltr: true, placeholder: "192.168.1.100", required: true }) : "");
}

function renderStep1(){
  let out = sectionHtml("1", "نوع التثبيت",
    '<div class="choices">' +
      choiceHtml("kind", "INSTITUTION", "مؤسسة جديدة", "إنشاء المنشأة والفرع الأول وتهيئة الإدارة.", "building") +
      choiceHtml("kind", "BRANCH", "ربط جهاز فرع", "الاتصال بخادم موجود دون قاعدة بيانات مستقلة.", "network") +
      choiceHtml("kind", "INDEPENDENT_BRANCH", "خادم فرع مستقل", "إعداد هوية الجهاز أولًا بانتظار الاعتماد المركزي.", "server") +
    '</div>', "اختيار بنية التشغيل");

  if (!independent()) {
    out += sectionHtml("2", "بيئة التشغيل",
      '<div class="choices">' +
        choiceHtml("mode", "LOCAL", "محلي", "خادم داخل الجهاز أو الشبكة الداخلية.", "monitor") +
        choiceHtml("mode", "CLOUD", "سحابي", "الاتصال بخادم HTTPS مجهّز مسبقًا.", "cloud") +
        choiceHtml("mode", "HYBRID", "محلي وسحابي", "تشغيل محلي مع خطة ربط سحابية.", "network") +
      '</div>' +
      (state.kind === "BRANCH"
        ? noteHtml("جهاز الفرع يعتمد على الخادم المحدد ولا يُنشئ مرجع كتابة مستقلًا.")
        : state.mode === "HYBRID"
          ? noteHtml("لا يمنح اختيار الهجين خادمين صلاحية تأكيد حجوزات مستقلة.", true)
          : ""),
      "تحديد مسار البيانات");

    let conn = "";
    if (!remote()) conn += customIpDropdown();
    if (remote() || state.mode === "HYBRID") {
      conn += fieldHtml("endpoint", "رابط خادم مراسيم HTTPS", {
        type: "url", ltr: true, required: true, placeholder: "https://mrasim.example.invalid/"
      });
    }
    if (remote()) {
      conn += fieldHtml("key", newCloud() ? "مفتاح تهيئة المؤسسة السحابية" : "مفتاح الربط أحادي الاستخدام", {
        type: "password", ltr: true, required: true, max: 64,
        hint: "64 رمزًا سداسيًا عشريًا. استخدم مفتاحًا تجريبيًا فقط."
      });
    }
    out += sectionHtml("3", "إعدادات الاتصال والشبكة",
      '<div class="field-grid">' + conn + '</div>' +
      (!remote() ? noteHtml(currentIp() === "127.0.0.1"
        ? "هذا العنوان (127.0.0.1) لا يتيح الوصول من الهاتف أو الأجهزة الأخرى في الشبكة."
        : "سيحدد النظام عنوان الشبكة الفعلي تلقائيًا عند تشغيل المثبت.", currentIp() === "127.0.0.1") : ""),
      remote() ? "اتصال مشفّر HTTPS" : "إعدادات الشبكة المحلية");
  } else {
    out += sectionHtml("2", "إعداد هوية الفرع المستقل",
      noteHtml("لا تُنشأ قاعدة بيانات ولا تعمل المزامنة في هذه المرحلة. يلزم اعتماد المالك المركزي قبل التفعيل الكامل.", true),
      "وضع الاعتماد المسبق");
  }
  return out;
}

function renderStep2(){
  if (independent()) {
    return sectionHtml("1", "بيانات الربط العامة",
      '<div class="field-grid">' +
        fieldHtml("orgId", "معرّف المؤسسة", { required: true, ltr: true, placeholder: "32 رمزًا سداسيًا عشريًا", max: 32 }) +
        fieldHtml("branchId", "معرّف الفرع", { required: true, ltr: true, placeholder: "32 رمزًا سداسيًا عشريًا", max: 32 }) +
      '</div>' +
      noteHtml("يُعِد النظام هوية الجهاز العامة أولًا؛ تُستكمل الحزمة والتفويض في مسار اعتماد الفرع الحقيقي. هذه المعاينة لا تنشئ مفاتيح."),
      "معرّفات التوثيق");
  }
  if (!identity()) {
    return sectionHtml("1", "استيراد بيانات المؤسسة والفرع",
      noteHtml("يُستورد اسم المؤسسة والفرع والبوابات تلقائيًا من الخادم بعد التحقق من مفتاح الربط. لا يُنشأ حساب مالك جديد؛ تسجّل الدخول لاحقًا بالحساب المفوّض."),
      "مزامنة تلقائية");
  }
  const logoHtml = '<div class="field">' +
    '<span class="field-label"><span>شعار المؤسسة (اختياري)</span><span class="field-meta">PNG / JPEG · 500 ك.ب</span></span>' +
    '<div class="logo-drop">' +
      '<div class="logo-thumb">' + (state.logoData ? '<img src="' + esc(state.logoData) + '" alt="معاينة الشعار">' : ico('image')) + '</div>' +
      '<div class="logo-info"><strong>' + esc(state.logoName || "الشعار الافتراضي") + '</strong><small>' + (state.logoData ? "تم تحميل المعاينة" : "اختياري للعرض") + '</small></div>' +
      '<div class="logo-actions">' +
        '<label class="file-trigger"><span>اختيار</span><input type="file" name="logoFile" accept="image/png,image/jpeg"></label>' +
        (state.logoData ? '<button type="button" class="tool-btn" style="height:27px;padding:0 8px" id="btn-clear-logo">إزالة</button>' : '') +
      '</div>' +
    '</div></div>';

  return sectionHtml("1", "بيانات المؤسسة والفرع",
    '<div class="field-grid">' +
      fieldHtml("name", "اسم المؤسسة", { required: true, placeholder: "مثال: مؤسسة مراسيم للمناسبات", max: 180 }) +
      fieldHtml("branch", "اسم الفرع الأول", { required: true, placeholder: "الفرع الرئيسي", max: 180 }) +
      (!remote() ? fieldHtml("city", "المدينة", { placeholder: "تعز", max: 250 }) + logoHtml : "") +
    '</div>', "الهوية المؤسسية") +
    sectionHtml("2", "البوابات الاختيارية",
      '<div class="toggle-list">' +
        toggleHtml("customers", "تفعيل بوابة العملاء", "عرض القاعات والخدمات واستقبال طلبات الحجز.") +
        toggleHtml("suppliers", "تفعيل بوابة الموردين", "إدارة التكليفات واستلام إثباتات التنفيذ.") +
      '</div>',
      "يمكن تعديلها من الإدارة لاحقًا") +
    sectionHtml("3", "حساب المالك الأساسي",
      '<div class="field-grid">' +
        fieldHtml("owner", "اسم المالك", { required: true, placeholder: "الاسم الكامل للمالك" }) +
        fieldHtml("username", "اسم المستخدم", { required: true, ltr: true, placeholder: "owner", max: 64 }) +
        fieldHtml("password", "كلمة المرور المؤقتة", { type: "password", required: true, ltr: true, hint: "12–72 بايت، وتُغيّر عند أول دخول." }) +
        fieldHtml("confirm", "تأكيد كلمة المرور", { type: "password", required: true, ltr: true, hint: "بيانات تجريبية فقط ولا تُرسل خارج الصفحة." }) +
      '</div>',
      "صلاحيات الإدارة العليا");
}

function getEntries(){
  if (independent()) {
    return [
      ["نوع التثبيت", kindNames[state.kind]],
      ["معرّف المؤسسة", state.orgId || "لم يُحدد"],
      ["معرّف الفرع", state.branchId || "لم يُحدد"],
      ["التشغيل والمزامنة", "غير مفعّلين (بانتظار الاعتماد)"]
    ];
  }
  const imported = remote() && !newCloud();
  return [
    ["نوع التثبيت", kindNames[state.kind]],
    ["بيئة التشغيل", modeNames[state.mode]],
    ["عنوان الاتصال", remote()
      ? (state.endpoint || "لم يُحدد")
      : (currentIp() || "لم يُحدد") + (state.mode === "HYBRID" ? " / " + (state.endpoint || "لم يُحدد") : "")],
    ["المؤسسة", imported ? "تُستورد من الخادم" : (state.name || "لم تُحدد")],
    ["الفرع", imported ? "يُستورد من الخادم" : (state.branch || "لم يُحدد")],
    ...(!remote() ? [["المدينة", state.city || "—"]] : []),
    ["بوابة العملاء", imported ? "حسب الخادم" : (state.customers ? "مفعّلة" : "داخلي فقط")],
    ["بوابة الموردين", imported ? "حسب الخادم" : (state.suppliers ? "مفعّلة" : "تنفيذ داخلي")],
    ["حساب المالك", imported ? "حساب مفوّض من الخادم" : (state.username || "—")],
    ...(!remote() ? [["الشعار", state.logoName || "شعار مراسيم الافتراضي"]] : [])
  ];
}

function buildPlan(){
  if (independent()) {
    return [
      ["التحقق من المعرّفات", "فحص صيغة معرّف المؤسسة والفرع"],
      ["إعداد هوية الجهاز", "تحضير الهوية العامة للفرع المستقل"],
      ["عرض الخطوة التالية", "تجهيز ملخص الاعتماد المركزي"]
    ];
  }
  if (remote()) {
    return [
      ["التحقق من عنوان الخادم", "فحص رابط HTTPS المستهدف"],
      [newCloud() ? "تهيئة المؤسسة السحابية" : "التحقق من مفتاح الربط", "مطابقة المفتاح والصلاحيات"],
      ["حفظ إعدادات الاتصال", "تجهيز واجهة تسجيل الدخول المكتبية"]
    ];
  }
  return [
    ["تجهيز بيئة التشغيل", "تجهيز مجلد البيانات وتأمين الصلاحيات"],
    ["تشغيل قاعدة البيانات", "تهيئة خدمة MySQL المحلية"],
    ["إنشاء الجداول وحساب المالك", "بناء هوية المنشأة ومصفوفة الصلاحيات"],
    ["تشغيل خادم مراسيم", "تهيئة الخدمات وربط الشبكة المحلية"],
    ["إنشاء تطبيق الهاتف", "إعداد تطبيق Android"]
  ];
}

const phaseLabels = { waiting: "بانتظار التنفيذ", active: "جارٍ التنفيذ", done: "اكتملت", failed: "توقفت هنا" };

function renderStep3(){
  if (!state.run) {
    const rows = getEntries();
    let html = sectionHtml("1", "مراجعة الإعدادات النهائية",
      '<dl class="review-grid">' + rows.map(([k, v]) =>
        '<div class="review-cell' + (k === "عنوان الاتصال" ? ' wide' : '') + '"><dt>' + esc(k) + '</dt><dd><bdi>' + esc(v) + '</bdi></dd></div>'
      ).join("") + '</dl>' +
      noteHtml("راجع البيانات بدقة؛ لن يبدأ التنفيذ إلا بالضغط على زر «بدء التهيئة». سيتم تجهيز بيئة التشغيل الفعلية بعد التأكيد."),
      "تأكيد قبل التنفيذ");
    return html;
  }

  const r = state.run;
  const doneCount = r.status.filter(s => s === "done").length;
  const pct = Math.round((doneCount / r.status.length) * 100);
  const heading = r.done ? "اكتملت التهيئة بنجاح" : r.failed ? "تعثر التنفيذ" : "جارٍ تنفيذ التهيئة…";

  let body =
    '<div class="progress-top"><div><h3>' + heading + '</h3><small>اكتملت ' + doneCount + ' من ' + r.status.length + ' مراحل</small></div><div class="progress-pct">' + pct + '%</div></div>' +
    '<div class="progress-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><span style="width:' + pct + '%"></span></div>' +
    '<ol class="phases">' + r.plan.map(([t, d], i) =>
      '<li class="phase-item" data-state="' + r.status[i] + '">' +
        '<div class="phase-left"><i class="phase-ico">' + (r.status[i] === "done" ? "✓" : r.status[i] === "failed" ? "!" : (i + 1)) + '</i>' +
        '<div><strong>' + esc(t) + '</strong><small>' + esc(d) + '</small></div></div>' +
        '<span class="phase-tag">' + phaseLabels[r.status[i]] + '</span></li>'
    ).join("") + '</ol>' +
    '<div class="console-box"><div class="console-head"><span>سجل التنفيذ المباشر</span><span>MRASIM-SETUP.LOG</span></div>' +
    '<div class="log-body" id="log-body">' + r.logs.map(l =>
      '<div class="log-line ' + l.cls + '"><span class="log-ts">[' + esc(l.ts) + ']</span><span class="log-msg">' + esc(l.msg) + '</span></div>'
    ).join("") + '</div></div>';

  if (r.failed) {
    body += '<div class="error-banner" role="alert" style="margin-top:12px"><div class="error-banner-left">' + ico('alert') +
      '<span><strong>توقف تنفيذ التهيئة.</strong> راجع سجل التنفيذ قبل إعادة المحاولة.</span></div></div>';
  } else if (r.done) {
    body += '<div class="success-box" role="status"><span class="success-ico">' + ico('check') + '</span><div><strong>' +
      (independent() ? "الهوية جاهزة للاعتماد" : "اكتملت جميع خطوات التهيئة بنجاح") +
      '</strong><small>' +
      (independent()
        ? "يتطلب تشغيل الفرع المستقل اكتمال الاعتماد الموقّع من المركز."
        : "أصبح زر «فتح تسجيل الدخول» متاحًا بعد نتيجة نجاح المثبت الفعلية.") +
      '</small></div></div>';
  } else {
    body += noteHtml("يجري تنفيذ التهيئة عبر مشغّل مراسيم المثبّت.");
  }
  return sectionHtml("1", "متابعة التنفيذ المباشر", body, "وحدة التثبيت");
}

function getChecklist(){
  if (state.step === 1) {
    if (independent()) return [["اختيار بنية فرع مستقل", true]];
    const items = [["نوع التثبيت وبيئة التشغيل", true]];
    if (!remote()) items.push(["عنوان IPv4 صالح", validIp(currentIp())]);
    if (remote() || state.mode === "HYBRID") items.push(["رابط HTTPS صالح", isValidHttps(state.endpoint)]);
    if (remote()) items.push(["مفتاح الربط (64 رمزًا)", /^[a-f0-9]{64}$/i.test(state.key)]);
    return items;
  }
  if (state.step === 2) {
    if (independent()) {
      return [
        ["معرّف المؤسسة (32 رمزًا)", /^[a-f0-9]{32}$/i.test(state.orgId)],
        ["معرّف الفرع (32 رمزًا)", /^[a-f0-9]{32}$/i.test(state.branchId)]
      ];
    }
    if (!identity()) return [["استيراد تلقائي من الخادم", true]];
    const pwBytes = new TextEncoder().encode(state.password).length;
    return [
      ["اسم المؤسسة والفرع", !!(state.name.trim() && state.branch.trim())],
      ["اسم المالك والمستخدم", !!(state.owner.trim() && /^[a-z0-9][a-z0-9_.-]{2,63}$/i.test(state.username))],
      ["كلمة المرور وتطابقها", pwBytes >= 12 && pwBytes <= 72 && state.password === state.confirm]
    ];
  }
  return [
    ["مراجعة الإعدادات", true],
    ["تنفيذ التهيئة", !!(state.run && state.run.done)]
  ];
}

function updateDock(){
  const r = state.run;
  $("rail-mode-pill").textContent = independent() ? "فرع مستقل" : modeNames[state.mode].split(" ")[0];
  $("sb-arch").textContent = kindNames[state.kind] + (independent() ? "" : " · " + modeNames[state.mode]);
  $("sb-state").textContent = r?.failed ? "توقف التنفيذ" : r?.done ? "اكتملت التهيئة" : r ? "جارٍ التنفيذ…" : "جاهز — الخطوة " + state.step + " من 3";
}

function render(scrollTop = false){
  if (state.login) {
    renderLoginView();
    return;
  }
  $("workbench").hidden = false;
  $("login-stage").hidden = true;
  $("win-footer").hidden = false;

  // Stepper Rail
  $("stepper").innerHTML = stepsMeta.map(([t, d], i) => {
    const idx = i + 1;
    const isDone = idx < state.step || (idx === 3 && state.run && state.run.done);
    const isActive = idx === state.step;
    const canJump = !state.run && idx < state.step;
    return '<li class="step-item ' + (isActive ? 'active' : isDone ? 'done' : '') + (canJump ? ' clickable' : '') + '" ' +
      (isActive ? 'aria-current="step"' : '') + (canJump ? ' data-jump-step="' + idx + '" tabindex="0"' : '') + '>' +
      '<span class="step-num">' + (isDone ? '✓' : idx) + '</span>' +
      '<span class="step-body"><strong>' + esc(t) + '</strong><small>' + esc(d) + '</small></span></li>';
  }).join("");

  // Titlebar breadcrumb
  $("titlebar-crumb").innerHTML = '<span>المرحلة ' + state.step + ' من 3</span><span class="sep">|</span><strong>' + esc(stepsMeta[state.step - 1][0]) + '</strong>';

  // Workspace content
  const titles = [
    "حدد بيئة تشغيل مراسيم",
    independent() ? "بيانات هوية الفرع المستقل" : !identity() ? "ربط الجهاز بالمؤسسة" : "عرّف مؤسستك وحساب المالك",
    state.run ? "تهيئة النظام ومتابعة التنفيذ" : "راجع الإعدادات قبل بدء التهيئة"
  ];
  const subs = [
    "اختر نوع التثبيت وبيئة التشغيل وإعدادات الشبكة ذات الصلة.",
    independent() ? "أدخل معرّفي المؤسسة والفرع لتحضير الهوية العامة." : !identity() ? "سيتم استيراد بيانات المنشأة تلقائيًا من الخادم." : "أدخل بيانات المؤسسة والفرع وحساب المالك واضبط البوابات الاختيارية.",
    state.run ? "راقب حالة كل مرحلة وسجل التنفيذ المباشر داخل النافذة." : "تأكد من صحة جميع الإعدادات ثم اضغط على «بدء التهيئة»."
  ];
  const pctStep = Math.round((state.step / 3) * 100);

  const errHtml = state.errorMsg
    ? '<div class="error-banner" id="error-banner" role="alert"><div class="error-banner-left">' + ico('alert') + '<span>' + esc(state.errorMsg) + '</span></div><button type="button" class="error-close" id="btn-dismiss-err" aria-label="إغلاق التنبيه">&times;</button></div>'
    : "";

  const headerHtml =
    '<header class="step-header"><div><span class="eyebrow">الخطوة ' + state.step + ' من 3</span><h1>' + esc(titles[state.step - 1]) + '</h1><p>' + esc(subs[state.step - 1]) + '</p></div>' +
    '<div class="step-progress-mini"><span>التقدم ' + pctStep + '%</span><div class="mini-bar"><i style="width:' + pctStep + '%"></i></div></div></header>';

  $("wizard").innerHTML = headerHtml + errHtml + [renderStep1, renderStep2, renderStep3][state.step - 1]();
  updateDock();

  // Footer & Toolbar buttons
  const r = state.run;
  const busy = !!(r && !r.done && !r.failed);
  $("btn-back").hidden = state.step === 1 || !!r;
  $("btn-next").disabled = busy;
  $("btn-example").hidden = true;
  $("btn-next").textContent = state.step < 3
    ? "متابعة ←"
    : !r
      ? "بدء التهيئة"
      : r.done
        ? (independent() ? "إنهاء وإعادة المعاينة" : "فتح تسجيل الدخول")
        : r.failed
          ? "إعادة المحاولة"
          : "جارٍ التهيئة…";

  $("footer-status").innerHTML = '<strong>الخطوة ' + state.step + ' من 3</strong><span>·</span><span>' +
    (busy ? "يرجى الانتظار حتى اكتمال التهيئة…" : r?.done ? "اكتملت التهيئة بنجاح" : r?.failed ? "توقف التنفيذ — جاهز لإعادة المحاولة" : "تهيئة فعلية عبر مثبت مراسيم") + '</span>';

  if (scrollTop) $("wizard").scrollTop = 0;
  const lb = $("log-body");
  if (lb) lb.scrollTop = lb.scrollHeight;
}

function renderLoginView(){
  $("workbench").hidden = true;
  $("win-footer").hidden = true;
  $("btn-example").hidden = true;
  $("login-stage").hidden = false;
  $("titlebar-crumb").innerHTML = '<span>مراسيم ERP</span><span class="sep">|</span><strong>شاشة تسجيل الدخول</strong>';
  $("sb-state").textContent = "تم الانتقال إلى نافذة الدخول (معاينة)";

  $("login-stage").innerHTML =
    '<div class="login-card">' +
      '<div class="brand-mark">' + ico('building') + '</div>' +
      '<h2>تسجيل الدخول إلى مراسيم</h2>' +
      '<p class="sub">معاينة لنافذة سطح المكتب الرئيسية بعد اكتمال التهيئة</p>' +
      '<label class="field"><span class="field-label"><span>اسم المستخدم</span></span><input type="text" value="' + esc(state.username || "owner") + '" dir="ltr" readonly></label>' +
      '<label class="field"><span class="field-label"><span>كلمة المرور</span></span><input type="password" placeholder="غير متاح في وضع المعاينة" disabled></label>' +
      '<div class="login-actions">' +
        '<button type="button" class="btn primary" disabled>دخول النظام الحقيقي غير متاح في المعاينة</button>' +
        '<button type="button" class="btn" id="btn-restart-from-login">بدء معاينة جديدة للمعالج</button>' +
      '</div>' +
      noteHtml("لم يحدث اتصال أو تثبيت فعلي. يمكنك الضغط على الزر أعلاه لتجربة مسار إعداد آخر.") +
    '</div>';
}

function validIp(v){
  const p = String(v || "").trim().split(".");
  return p.length === 4 && p.every(x => /^\d{1,3}$/.test(x) && +x >= 0 && +x <= 255) && v.trim() !== "0.0.0.0";
}
function isValidHttps(v){
  try {
    const u = new URL(String(v || "").trim());
    return u.protocol === "https:" && !u.username && !u.password && !u.search && !u.hash;
  } catch { return false; }
}
function validateStep(){
  if (state.step === 1 && !independent()) {
    if (!remote() && !validIp(currentIp())) throw Error("أدخل عنوان IPv4 صالحًا (مثال: 192.168.1.100).");
    if ((remote() || state.mode === "HYBRID") && !isValidHttps(state.endpoint)) {
      throw Error("أدخل رابط HTTPS صالحًا دون بيانات دخول أو استعلام.");
    }
    if (remote() && !/^[a-f0-9]{64}$/i.test(state.key)) {
      throw Error("أدخل مفتاح الربط يتكون من 64 رمزًا سداسيًا عشريًا.");
    }
  }
  if (state.step === 2 && independent()) {
    if (!/^[a-f0-9]{32}$/i.test(state.orgId) || !/^[a-f0-9]{32}$/i.test(state.branchId)) {
      throw Error("أدخل معرّفي المؤسسة والفرع: 32 رمزًا سداسيًا عشريًا لكل منهما.");
    }
  }
  if (state.step === 2 && identity()) {
    if (!state.name.trim() || !state.branch.trim() || !state.owner.trim()) {
      throw Error("أكمل اسم المؤسسة والفرع الأول واسم المالك.");
    }
    if (!/^[a-z0-9][a-z0-9_.-]{2,63}$/i.test(state.username)) {
      throw Error("اسم المستخدم يجب أن يبدأ بحرف أو رقم لاتيني ويتكون من 3–64 رمزًا.");
    }
    const n = new TextEncoder().encode(state.password).length;
    if (n < 12 || n > 72 || state.password !== state.confirm) {
      throw Error("أدخل كلمتي مرور متطابقتين بطول يتراوح بين 12 و72 بايت.");
    }
  }
}

function nowTs(){
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, "0")).join(":");
}
const nativeBridge=window.chrome?.webview;
const pendingNative=new Map();
let nativeEnvironment=null;
function nativeRequest(command,payload={}){
  return new Promise((resolve,reject)=>{
    if(!nativeBridge)return reject(new Error('افتح معالج التهيئة من اختصار مراسيم المثبت على Windows.'));
    const id=crypto.randomUUID();pendingNative.set(id,{resolve,reject});nativeBridge.postMessage({id,command,payload});
  });
}
const onNativeMessage=event=>{
  const reply=event.data;
  const pending=pendingNative.get(reply.id);
  if(!pending)return;
  if(reply.progress){
    if(state.run){
      state.run.logs.push({ts:nowTs(),msg:String(reply.progress),cls:''});
      if(state.run.logs.length>80)state.run.logs.shift();
      const stageMap=remote()?{prepare:0,connect:0,link:1,verify:1,provision:1,'save-link':2,save:2}: {prepare:0,storage:0,database:1,identity:2,schema:2,server:3,android:4};
      const i=stageMap[reply.stage];
      if(Number.isInteger(i)&&i>state.run.index){
        for(let j=0;j<i;j++)state.run.status[j]='done';
        state.run.index=i;state.run.status[i]='active';
      }
      render();
    }
    return;
  }
  pendingNative.delete(reply.id);
  if(reply.ok)pending.resolve(reply.data);else pending.reject(new Error(reply.error||'تعذر تنفيذ التهيئة.'));
};
nativeBridge?.addEventListener('message',onNativeMessage);

async function advancedBranchSetup(){
  // Existing signed import/lease/enrollment implementation runs at the approved
  // native host origin. Do not redirect to an untrusted path or simulate provisioning.
  const response=await fetch('./classic-setup.html',{cache:'no-store'});
  if(!response.ok)throw new Error('واجهة اعتماد الفرع المستقل غير متاحة.');
  const doc=new DOMParser().parseFromString(await response.text(),'text/html');
  doc.querySelectorAll('script').forEach(node=>node.remove());
  document.querySelectorAll('head style,head link[rel=stylesheet]').forEach(node=>node.remove());
  for(const style of doc.querySelectorAll('head style,head link[rel=stylesheet]'))document.head.appendChild(document.importNode(style,true));
  nativeBridge?.removeEventListener('message',onNativeMessage);
  document.body.replaceChildren(...[...doc.body.childNodes].map(node=>document.importNode(node,true)));
  const script=document.createElement('script');script.src='/js/windows-first-run.js';document.body.appendChild(script);
}
async function runProvision(){
  const run=state.run;
  try{
    if(!nativeEnvironment?.runtimeReady)throw new Error('مكونات التشغيل غير جاهزة. أعد تشغيل مثبت مراسيم.');
    if(independent()){await advancedBranchSetup();return;}
    const payload={kind:state.kind,mode:state.mode,ip:currentIp(),endpoint:state.endpoint,key:state.key,
      name:state.name,branch:state.branch,city:state.city,owner:state.owner,username:state.username,
      password:state.password,confirm:state.confirm,logo:remote()?'':state.logoData,
      customers:state.customers,suppliers:state.suppliers,cloudNew:newCloud(),orgId:state.orgId,branchId:state.branchId};
    const result=await nativeRequest('provision',payload);
    if(!result||typeof result!=='object')throw new Error('لم يرد إثبات تجهيز البيئة.');
    state.result=result;
    if(result.name)state.name=String(result.name);
    if(result.branch)state.branch=String(result.branch);
    run.status=run.status.map(()=> 'done');run.done=true;
    run.logs.push({ts:nowTs(),msg:'اكتملت التهيئة وفق نتيجة المثبت الفعلية.',cls:'ok'});
    state.password=state.confirm=state.key='';
  }catch(error){
    run.failed=true;run.status[run.index]='failed';state.errorMsg=error.message;
    run.logs.push({ts:nowTs(),msg:error.message,cls:'bad'});
  }
  render();
}

function hardReset(){
  clearTimeout(simTimer);
  state = freshState();
  render(true);
}

/* ===== EVENT DELEGATION ===== */
$("wizard").addEventListener("input", e => {
  const t = e.target;
  if (t.name in state && t.type !== "file" && t.type !== "radio") {
    state[t.name] = t.type === "checkbox" ? t.checked : t.value;
    state.errorMsg = "";
    if (t.name === "password" || t.name === "confirm") {
      const mp = $("meta-password");
      if (mp && state.password) {
        const bytes = new TextEncoder().encode(state.password).length;
        mp.textContent = bytes + " / 72 بايت";
        mp.className = "field-meta " + (bytes >= 12 && bytes <= 72 ? "ok" : "bad");
      }
      const mc = $("meta-confirm");
      if (mc && state.confirm) {
        const ok = state.password === state.confirm;
        mc.textContent = ok ? "متطابقة" : "غير متطابقة";
        mc.className = "field-meta " + (ok ? "ok" : "bad");
      }
    }
    updateDock();
  }
});

$("wizard").addEventListener("change", e => {
  const t = e.target;
  if (t.type === "radio") {
    state[t.name] = t.value;
    state.errorMsg = "";
    state.ipMenuOpen = false;
    render();
    return;
  }
  if (t.name === "logoFile") {
    const f = t.files && t.files[0];
    if (!f) return;
    if (!/^image\/(png|jpeg)$/.test(f.type) || f.size > 500 * 1024) {
      t.value = "";
      state.errorMsg = "اختر صورة بصيغة PNG أو JPEG لا يتجاوز حجمها 500 كيلوبايت.";
      render();
      return;
    }
    state.logoName = f.name;
    state.errorMsg = "";
    const reader = new FileReader();
    reader.onload = () => { state.logoData = String(reader.result); render(); };
    reader.readAsDataURL(f);
  }
});

$("wizard").addEventListener("click", e => {
  const reveal = e.target.closest("[data-reveal]");
  if (reveal) {
    const inp = $("input-" + reveal.dataset.reveal);
    if (inp) {
      inp.type = inp.type === "password" ? "text" : "password";
      reveal.textContent = inp.type === "password" ? "إظهار" : "إخفاء";
    }
    return;
  }
  if (e.target.closest("#ip-trigger")) {
    state.ipMenuOpen = !state.ipMenuOpen;
    const sel = $("ip-select");
    if (sel) sel.classList.toggle("open", state.ipMenuOpen);
    return;
  }
  const ipOpt = e.target.closest("[data-ip-val]");
  if (ipOpt) {
    state.ip = ipOpt.dataset.ipVal;
    state.ipMenuOpen = false;
    state.errorMsg = "";
    render();
    return;
  }
  if (e.target.closest("#btn-clear-logo")) {
    state.logoName = "";
    state.logoData = "";
    render();
    return;
  }
  if (e.target.closest("#btn-dismiss-err")) {
    state.errorMsg = "";
    render();
  }
});

document.addEventListener("click", e => {
  if (state.ipMenuOpen && !e.target.closest("#ip-select")) {
    state.ipMenuOpen = false;
    const sel = $("ip-select");
    if (sel) sel.classList.remove("open");
  }
});

$("stepper").addEventListener("click", e => {
  const item = e.target.closest("[data-jump-step]");
  if (!item || state.run) return;
  state.step = Number(item.dataset.jumpStep);
  state.errorMsg = "";
  render(true);
});

$("wizard").addEventListener("submit", async e => {
  e.preventDefault();
  try {
    state.errorMsg = "";
    if (state.step < 3) {
      validateStep();
      state.step++;
      render(true);
      return;
    }
    if (state.run && state.run.done) {
      await nativeRequest("open");
      return;
    }
    if (state.run && state.run.failed) {
      state.run.status[state.run.index] = "active";
      state.run.failed = false;
      state.failDemo = false;
      state.run.logs.push({ ts: nowTs(), msg: "RETRY: إعادة محاولة «" + state.run.plan[state.run.index][0] + "»…", cls: "" });
      render();
      await runProvision();
      return;
    }
    if (state.run) return;
    const p = buildPlan();
    state.run = {
      plan: p,
      status: p.map((_, i) => i === 0 ? "active" : "waiting"),
      index: 0,
      done: false,
      failed: false,
      logs: [{ ts: nowTs(), msg: "INIT: بدء التهيئة — " + p[0][0] + "…", cls: "" }]
    };
    render();
    await runProvision();
  } catch (err) {
    state.errorMsg = err.message;
    render(true);
  }
});

$("btn-back").addEventListener("click", () => {
  if (state.step > 1 && !state.run) {
    state.step--;
    state.errorMsg = "";
    render(true);
  }
});

$("btn-example").addEventListener("click", () => {
  state.errorMsg = "";
  if (state.step === 1) {
    if (!independent()) {
      state.ip = "192.168.1.100";
      if (remote() || state.mode === "HYBRID") state.endpoint = "https://mrasim.example.invalid/";
      if (remote()) state.key = "0".repeat(64);
    }
  } else if (independent()) {
    state.orgId = "a".repeat(32);
    state.branchId = "b".repeat(32);
  } else if (identity()) {
    Object.assign(state, {
      name: "مؤسسة النور للمناسبات",
      branch: "الفرع الرئيسي",
      city: "تعز",
      owner: "مالك تجريبي",
      username: "owner",
      password: "Preview@12345",
      confirm: "Preview@12345",
      customers: true,
      suppliers: true
    });
  }
  render();
});

$("login-stage").addEventListener("click", e => {
  if (e.target.closest("#btn-restart-from-login")) hardReset();
});

/* ===== NATIVE DESKTOP WINDOW CONTROLS ===== */
const stage = $("os-stage");
const win = $("app-window");
const tbApp = $("tb-app");

function setMinimized(min){
  win.classList.toggle("minimized", min);
  tbApp.classList.toggle("inactive", min);
  if (min) stage.classList.remove("maximized");
}
$("win-min").addEventListener("click", () => setMinimized(true));
$("win-max").addEventListener("click", () => {
  setMinimized(false);
  stage.classList.toggle("maximized");
});
tbApp.addEventListener("click", () => setMinimized(!win.classList.contains("minimized")));
$("tb-start").addEventListener("click", () => setMinimized(false));

function openResetModal(){ $("modal-backdrop").hidden = false; }
function closeResetModal(){ $("modal-backdrop").hidden = true; }
$("win-close").addEventListener("click", openResetModal);
$("btn-reset").addEventListener("click", openResetModal);
$("modal-cancel").addEventListener("click", closeResetModal);
$("modal-x").addEventListener("click", closeResetModal);
$("modal-backdrop").addEventListener("click", e => { if (e.target === $("modal-backdrop")) closeResetModal(); });
$("modal-confirm").addEventListener("click", () => { closeResetModal(); setMinimized(false); hardReset(); });

/* ===== LIVE TASKBAR CLOCK ===== */
function updateClock(){
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  $("tb-clock").textContent = hh + ":" + mm;
}
updateClock();
setInterval(updateClock, 15000);

render();

(async()=>{
  const badge=document.querySelector('.env-badge');
  if(badge)badge.textContent='تهيئة مراسيم الفعلية';
  try{
    nativeEnvironment=await nativeRequest('status');
    if(nativeEnvironment.configured){await nativeRequest('open');return;}
    if(nativeEnvironment.preparedBranchIdentity||nativeEnvironment.branchPreparationBlocked){await advancedBranchSetup();return;}
    if(Array.isArray(nativeEnvironment.addresses)&&nativeEnvironment.addresses.length){
      ipChoices.splice(0,ipChoices.length,...nativeEnvironment.addresses.map(val=>({val,label:val==='127.0.0.1'?'الجهاز الحالي':'عنوان الشبكة المحلية',badge:'متاح'})),{val:'manual',label:'إدخال يدوي',badge:'مخصص'});
      state.ip=ipChoices[0].val;
    }
    if(!nativeEnvironment.runtimeReady)throw new Error('مكونات التشغيل غير جاهزة. أعد تشغيل المثبت.');
    if(nativeEnvironment.prior){
      const prior=nativeEnvironment.prior;
      for(const field of ['kind','mode','name','branch','city','owner','username','endpoint'])if(typeof prior[field]==='string')state[field]=prior[field];
      for(const field of ['customers','suppliers'])if(typeof prior[field]==='boolean')state[field]=prior[field];
      if(typeof prior.ip==='string'&&validIp(prior.ip)){
        if(ipChoices.some(c=>c.val===prior.ip))state.ip=prior.ip;
        else{state.ip='manual';state.manualIp=prior.ip;}
      }
      state.password=state.confirm=state.key='';
    }
    document.documentElement.dataset.nativeReady='true';
    render();
  }catch(error){state.errorMsg=error.message;render();}
})();
