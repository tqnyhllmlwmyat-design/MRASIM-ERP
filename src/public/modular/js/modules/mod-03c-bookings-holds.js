/* ============================================================================
 * MRASIM ERP — Module 03C: Bookings Register & Holds / Alternatives Engine
 * Screens: #05 bookings-list | #06 holds-alternatives
 * Namespace: m3c- | Style ID: mrasim-mod-03c-style
 * Depends On: window.MRASIM_P3 (loaded from mod-03a-bookings-core.js)
 * ============================================================================ */
(function (global) {
  'use strict';

  var API = global.MRASIM;
  var P3 = global.MRASIM_P3;
  if (!API || !P3) return;

  var U = P3.util;
  var UI = P3.ui;

  function ensureStyles() {
    if (document.getElementById('mrasim-mod-03c-style')) return;
    var css = [
      '.m3c-wrap{display:flex;flex-direction:column;gap:16px;direction:rtl;}',
      '.m3c-stepper{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:10px 12px;background:#f8f6ef;border:1px solid #e6e1d3;border-radius:12px;}',
      '.m3c-step{font-size:11.5px;font-weight:700;padding:4px 10px;border-radius:999px;background:#eceae2;color:#667570;}',
      '.m3c-step.is-done{background:#e3f4ec;color:#0e6245;}',
      '.m3c-step.is-now{background:#0c2f27;color:#fffdf9;}',
      '.m3c-alt-list{display:flex;flex-direction:column;gap:8px;margin-top:8px;}',
      '.m3c-alt-card{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:11px 13px;border:1px solid #e4dfd2;border-radius:12px;background:#fdfcf9;flex-wrap:wrap;}',
      '.m3c-hold-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;}',
      '@media(max-width:920px){.m3c-hold-grid{grid-template-columns:1fr;}}',
      '.m3c-hold-card{background:#fff;border:1px solid #e5e1d5;border-radius:15px;padding:15px 16px;display:flex;flex-direction:column;gap:10px;box-shadow:0 2px 8px rgba(12,47,39,.04);}',
      '.m3c-hold-card.is-urgent{border-color:#f2a6a0;background:#fffafa;}',
      '.m3c-hold-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'mrasim-mod-03c-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  async function updateBookingById(id, expectedVersion, mutator) {
    var list = (API.db.get('bookings') || []).slice();
    var idx = list.findIndex(function (x) { return x.id === id; });
    if (idx === -1) return { ok: false, error: 'تعذر العثور على الحجز.' };
    if (expectedVersion != null && Number(list[idx].row_version || 1) !== Number(expectedVersion)) {
      return { ok: false, error: 'تعارض 409: تغيّرت نسخة السجل. حدّث الصفحة ثم أعد المحاولة.' };
    }
    var updated = mutator(Object.assign({}, list[idx]));
    if (!updated || updated.__error) return { ok: false, error: (updated && updated.__error) || 'إجراء غير مسموح.' };
    const old=list[idx];
    let action,data={};
    if(updated.state==='AWAITING_ALTERNATIVE'&&updated.alt_offer){
      action='booking.alternative';data={resource_id:updated.alt_offer.item_id,start:updated.alt_offer.start_at,end:updated.alt_offer.end_at};
    }else if(old.state==='AWAITING_ALTERNATIVE'&&updated.state==='ON_HOLD')action='booking.acceptHold';
    else if(old.state==='AWAITING_ALTERNATIVE'&&updated.state==='UNDER_REVIEW'){action='booking.respond';data={response:'REJECT'};}
    else if(updated.state==='ON_HOLD'){
      if(updated.item_id!==old.item_id||updated.event_start_at!==old.event_start_at)
        return {ok:false,error:'يجب تقديم البديل وتسجيل موافقة العميل أولاً.'};
      action='booking.hold';
    }else if(updated.state==='UNDER_REVIEW')action=old.state==='DRAFT'?'booking.submit':'booking.release';
    else if(updated.state==='CANCELLED'){action='booking.cancel';data={reason:updated.cancel_reason||''};}
    else action={CONFIRMED:'booking.confirm',IN_PROGRESS:'booking.start',CLOSED:'booking.close'}[updated.state];
    if(!action)return {ok:false,error:'انتقال الحالة غير صالح.'};
    try{
      await API.db.command(action,data,id,Number(expectedVersion));
      return {ok:true,booking:API.db.get('bookings').find(x=>x.id===id)};
    }catch(err){return {ok:false,error:err.message};}

  }

  /* --------------------------------------------------------------------------
   * LIFECYCLE DRAWER / MODAL (9 BUILD 46 STATES + GUARDED TRANSITIONS)
   * -------------------------------------------------------------------------- */
  function openLifecycleModal(booking) {
    var stMeta = P3.BOOKING_STATES[booking.state] || { label: booking.state, cls: 'm3a-b-muted' };
    var chain = ['DRAFT', 'UNDER_REVIEW', 'ON_HOLD', 'CONFIRMED', 'IN_PROGRESS', 'CLOSED'];
    var curIdx = chain.indexOf(booking.state);
    var stepperHtml = '<div class="m3c-stepper">' + chain.map(function (code, i) {
      var m = P3.BOOKING_STATES[code];
      var cls = i === curIdx ? 'is-now' : (curIdx > -1 && i < curIdx ? 'is-done' : '');
      return '<span class="m3c-step ' + cls + '">' + U.esc(m.label) + '</span>';
    }).join('') + '</div>';

    var actionsHtml = [];
    if (booking.state === 'DRAFT') {
      actionsHtml.push('<button type="button" class="m3a-btn m3a-btn-primary" data-m3c-tr="UNDER_REVIEW">إرسال للمراجعة (Submit)</button>');
    }
    if (booking.state === 'UNDER_REVIEW' || booking.state === 'AWAITING_ALTERNATIVE') {
      actionsHtml.push('<button type="button" class="m3a-btn m3a-btn-gold" data-m3c-tr="ON_HOLD">إنشاء احتفاظ مؤقت 24 ساعة (Hold)</button>');
      actionsHtml.push('<button type="button" class="m3a-btn m3a-btn-ghost" data-m3c-alt="1">اقتراح موعد/قاعة بديلة</button>');
    }
    if (booking.state === 'ON_HOLD') {
      actionsHtml.push('<button type="button" class="m3a-btn m3a-btn-primary" data-m3c-tr="CONFIRMED">تأكيد الحجز نهائياً (Confirm)</button>');
      actionsHtml.push('<button type="button" class="m3a-btn m3a-btn-ghost" data-m3c-tr="RELEASE">تحرير الاحتفاظ</button>');
    }
    if (booking.state === 'CONFIRMED') {
      actionsHtml.push('<button type="button" class="m3a-btn m3a-btn-primary" data-m3c-tr="IN_PROGRESS">بدء تشغيل الفعالية (Start)</button>');
    }
    if (booking.state === 'IN_PROGRESS') {
      actionsHtml.push('<button type="button" class="m3a-btn m3a-btn-primary" data-m3c-tr="CLOSED">إغلاق وإتمام الفعالية (Close)</button>');
    }
    if (['DRAFT', 'UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED'].indexOf(booking.state) !== -1) {
      actionsHtml.push('<button type="button" class="m3a-btn m3a-btn-danger" data-m3c-tr="CANCELLED">إلغاء الحجز</button>');
    }

    var ovNow = P3.checkOverlap({ itemId: booking.item_id, startDt: booking.event_start_at, endDt: booking.event_end_at, excludeBookingId: booking.id });
    var bodyHtml =
      stepperHtml +
      '<div class="m3a-fgrid" style="background:#fdfcf9;border:1px solid #ece8dc;border-radius:12px;padding:12px 14px;font-size:12.5px;">' +
        '<div><strong>رقم الحجز:</strong> ' + U.esc(booking.booking_no) + ' (v' + U.esc(booking.row_version || 1) + ')</div>' +
        '<div><strong>الحالة الحالية:</strong> <span class="m3a-badge ' + stMeta.cls + '">' + U.esc(stMeta.label) + '</span></div>' +
        '<div><strong>القاعة/القسم:</strong> ' + U.esc(booking.item_name) + '</div>' +
        '<div><strong>العميل:</strong> ' + U.esc(booking.customer_name) + '</div>' +
        '<div><strong>الموعد:</strong> ' + U.esc((booking.event_start_at || '').replace('T', ' ')) + '</div>' +
        '<div><strong>عدد الضيوف:</strong> ' + U.esc(booking.expected_guests || '-') + ' ضيف</div>' +
        '<div><strong>الإجمالي:</strong> <strong>' + U.esc(U.formatMoney(booking.total_amount, booking.currency_code)) + '</strong>' + (booking.applied_rule_name ? ' <span class="m3a-badge m3a-b-gold">' + U.esc(booking.applied_rule_name) + '</span>' : '') + '</div>' +
        '<div><strong>العربون:</strong> ' + U.esc(U.formatMoney(booking.deposit_paid || 0, booking.currency_code)) + ' / ' + U.esc(U.formatMoney(booking.deposit_required || 0, booking.currency_code)) + '</div>' +
      '</div>' +
      (!ovNow.ok ? '<div class="m3a-err is-show">تنبيه تعارض 409: ' + U.esc(ovNow.conflicts[0].title) + ' (' + U.esc(ovNow.conflicts[0].code) + ')</div>' : '') +
      '<div class="m3a-field"><label>دفعة عربون مسجلة (للتأكيد الفوري إذا لزم)</label><input type="number" min="0" class="m3a-input" id="m3cDepPaid" value="' + U.esc(booking.deposit_paid || 0) + '"></div>' +
      '<div class="m3a-field"><label>ملاحظة / سبب الإجراء (إلزامي للإلغاء)</label><input type="text" class="m3a-input" id="m3cNote" placeholder="مثال: تم استلام العربون أو إلغاء بناءً على طلب العميل..."></div>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;padding-top:4px;">' + actionsHtml.join('') + '</div>';

    var m = UI.modal({
      title: 'دورة حياة الحجز — ' + booking.booking_no,
      subtitle: booking.event_title + ' · ' + U.getBranchName(booking.unit_id),
      size: 'lg',
      trackDirty: false,
      bodyHtml: bodyHtml,
      onMount: function (el, helpers) {
        el.querySelectorAll('[data-m3c-tr]').forEach(function (btn) {
          btn.addEventListener('click', async function () {
            var target = btn.getAttribute('data-m3c-tr');
            var note = (el.querySelector('#m3cNote').value || '').trim();
            var depPaid = Number(el.querySelector('#m3cDepPaid').value || 0);

            if (target === 'ON_HOLD') {
              var ov = P3.checkOverlap({ itemId: booking.item_id, startDt: booking.event_start_at, endDt: booking.event_end_at, excludeBookingId: booking.id });
              if (!ov.ok) return helpers.setError('تعارض 409: ' + ov.error + ' (' + ov.conflicts[0].code + ')');
              var r = await updateBookingById(booking.id, booking.row_version, function (b) {
                b.state = 'ON_HOLD';
                b.hold_expires_at = U.addHoursIso(24);
                return b;
              });
              if (!r.ok) return helpers.setError(r.error);
              P3.logAudit('BOOKING_HELD', booking.booking_no, 'تحويل الحجز إلى احتفاظ مؤقت لمدة 24 ساعة');
              API.toast('تم تفعيل الاحتفاظ المؤقت للحجز ' + booking.booking_no + '.');
              helpers.close();
              return;
            }

            if (target === 'CONFIRMED') {
              var cd = P3.getHoldCountdown(booking.hold_expires_at);
              if (cd.expired) return helpers.setError('تعارض 409: انتهت مهلة الاحتفاظ. أعد فحص الإتاحة وجدد الاحتفاظ أولاً.');
              var ov2 = P3.checkOverlap({ itemId: booking.item_id, startDt: booking.event_start_at, endDt: booking.event_end_at, excludeBookingId: booking.id });
              if (!ov2.ok) return helpers.setError('تعارض 409: ' + ov2.error);
              if (depPaid < Number(booking.deposit_required || 0)) {
                return helpers.setError('تغطية العربون غير مكتملة: المطلوب ' + U.formatMoney(booking.deposit_required, booking.currency_code) + '، المسجل ' + U.formatMoney(depPaid, booking.currency_code) + '.');
              }
              var r2 = await updateBookingById(booking.id, booking.row_version, function (b) {
                b.state = 'CONFIRMED';
                b.deposit_paid = depPaid;
                b.hold_expires_at = null;
                return b;
              });
              if (!r2.ok) return helpers.setError(r2.error);
              P3.logAudit('BOOKING_CONFIRMED', booking.booking_no, 'تأكيد الحجز نهائياً بعد استيفاء العربون والتوفر');
              P3.pushNotification({ category: 'BOOKING', title: 'تم تأكيد الحجز ' + booking.booking_no, body: booking.event_title, severity: 'ok', linkPageId: 'bookings-list', refId: booking.id, unitId: booking.unit_id });
              API.toast('تم تأكيد الحجز ' + booking.booking_no + ' نهائياً.');
              helpers.close();
              return;
            }

            if (target === 'RELEASE') {
              var r3 = await updateBookingById(booking.id, booking.row_version, function (b) {
                b.state = 'UNDER_REVIEW';
                b.hold_expires_at = null;
                return b;
              });
              if (!r3.ok) return helpers.setError(r3.error);
              P3.logAudit('HOLD_RELEASED', booking.booking_no, 'تحرير الاحتفاظ وإعادة الحجز إلى قيد المراجعة');
              API.toast('تم تحرير الاحتفاظ للحجز ' + booking.booking_no + '.');
              helpers.close();
              return;
            }

            if (target === 'CANCELLED') {
              if (!note) return helpers.setError('يجب كتابة سبب الإلغاء قبل المتابعة.');
              var r4 = await updateBookingById(booking.id, booking.row_version, function (b) {
                b.state = 'CANCELLED';
                b.cancel_reason = note;
                b.hold_expires_at = null;
                return b;
              });
              if (!r4.ok) return helpers.setError(r4.error);
              P3.logAudit('BOOKING_CANCELLED', booking.booking_no, 'إلغاء الحجز: ' + note);
              API.toast('تم إلغاء الحجز ' + booking.booking_no + '.');
              helpers.close();
              return;
            }

            var rGen = await updateBookingById(booking.id, booking.row_version, function (b) {
              b.state = target;
              if (depPaid > 0) b.deposit_paid = depPaid;
              return b;
            });
            if (!rGen.ok) return helpers.setError(rGen.error);
            P3.logAudit('BOOKING_STATE_' + target, booking.booking_no, 'انتقال حالة الحجز إلى ' + target);
            API.toast('تم تحديث حالة الحجز ' + booking.booking_no + '.');
            helpers.close();
          });
        });

        var altBtn = el.querySelector('[data-m3c-alt]');
        if (altBtn) altBtn.addEventListener('click', async function () {
          helpers.close();
          openAlternativesModal(booking);
        });
      },
      actions: [
        { label: 'فتح عروض الأسعار', variant: 'ghost', onClick: function (c) { c.close(); API.setState({ workspaceId: 'daily-bookings', pageId: 'quotes' }); } },
        { label: 'إغلاق', variant: 'primary', onClick: function (c) { c.close(); } }
      ]
    });
    return m;
  }

  function openAlternativesModal(booking) {
    var alts = P3.suggestAlternatives({
      itemId: booking.item_id,
      startDt: booking.event_start_at,
      endDt: booking.event_end_at,
      branchId: booking.unit_id,
      guestCount: booking.expected_guests,
      excludeBookingId: booking.id
    });

    var listHtml = alts.length ? '<div class="m3c-alt-list">' + alts.map(function (a, i) {
      var deltaStr = a.delta === 0 ? 'نفس السعر' : ((a.delta > 0 ? '+' : '') + U.formatMoney(a.delta, a.currency));
      return '<div class="m3c-alt-card">' +
        '<div>' +
          '<div style="font-weight:800;color:#0c2f27;font-size:13px;">' + U.esc(a.itemName) + '</div>' +
          '<div style="font-size:12px;color:#52615c;">' + U.esc(a.startDt.replace('T', ' ')) + ' — ' + U.esc(a.reason) + '</div>' +
          '<div style="font-size:11.5px;margin-top:3px;">السعر الموسمي: <strong>' + U.esc(U.formatMoney(a.price, a.currency)) + '</strong> <span class="m3a-badge m3a-b-gold">' + U.esc(deltaStr) + '</span></div>' +
        '</div>' +
        '<div style="display:flex;gap:6px;">' +
          '<button type="button" class="m3a-btn m3a-btn-ghost" data-alt-offer="' + i + '">إرسال كبديل للعميل</button>' +
          '<button type="button" class="m3a-btn m3a-btn-primary" data-alt-apply="' + i + '">تطبيق فوري</button>' +
        '</div>' +
      '</div>';
    }).join('') : '<div class="m3a-empty">لم يعثر المحرك على بدائل متاحة خلال ±3 أيام في هذا الفرع.</div>';

    UI.modal({
      title: 'محرك البدائل الذكي — ' + booking.booking_no,
      subtitle: 'ترتيب تلقائي للفترات والقاعات المتاحة مع حساب فرق السعر الموسمي 2C',
      size: 'lg',
      trackDirty: false,
      bodyHtml: listHtml,
      onMount: function (el, helpers) {
        el.querySelectorAll('[data-alt-offer]').forEach(function (b) {
          b.addEventListener('click', async function () {
            var a = alts[Number(b.getAttribute('data-alt-offer'))];
            var r = await updateBookingById(booking.id, booking.row_version, function (bk) {
              bk.state = 'AWAITING_ALTERNATIVE';
              bk.hold_expires_at = null;
              bk.alt_offer = { item_id: a.itemId, item_name: a.itemName, start_at: a.startDt, end_at: a.endDt, price: a.price, expires_at: U.addHoursIso(24), status: 'PENDING' };
              return bk;
            });
            if (!r.ok) return helpers.setError(r.error);
            P3.logAudit('ALTERNATIVE_OFFERED', booking.booking_no, 'عرض بديل للعميل: ' + a.itemName + ' في ' + a.startDt);
            API.toast('تم إرسال عرض البديل للعميل بنجاح.');
            helpers.close();
          });
        });
        el.querySelectorAll('[data-alt-apply]').forEach(function (b) {
          b.addEventListener('click', async function () {
            var a = alts[Number(b.getAttribute('data-alt-apply'))];
            var r = await updateBookingById(booking.id, booking.row_version, function (bk) {
              bk.item_id = a.itemId;
              bk.item_name = a.itemName;
              bk.event_start_at = a.startDt;
              bk.event_end_at = a.endDt;
              bk.effective_price = a.price;
              bk.total_amount = a.price;
              bk.state = 'ON_HOLD';
              bk.hold_expires_at = U.addHoursIso(24);
              bk.alt_offer = null;
              return bk;
            });
            if (!r.ok) return helpers.setError(r.error);
            P3.logAudit('ALTERNATIVE_ACCEPTED', booking.booking_no, 'تطبيق البديل وتحويل الحجز لاحتفاظ مؤقت');
            API.toast('تم نقل الحجز إلى البديل المحدد بنجاح.');
            helpers.close();
          });
        });
      },
      actions: [{ label: 'إغلاق', variant: 'ghost', onClick: function (c) { c.close(); } }]
    });
  }

  /* --------------------------------------------------------------------------
   * SCREEN #05: BOOKINGS REGISTER (bookings-list)
   * -------------------------------------------------------------------------- */
  var bkgStateFilter = 'ALL';
  var bkgSearch = '';

  function renderBookingsList(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    P3.sweepExpiredHolds({ silent: true });
    ctx.actionsSlot.innerHTML =
      '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3cGoCalBtn">التقويم</button>' +
      '<button type="button" class="m3a-btn m3a-btn-primary" id="m3cNewBkgBtn">+ حجز جديد</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var all = (API.db.get('bookings') || []).filter(function (b) { return b && b.booking_no && b.event_title && (br === 'ALL' || b.unit_id === br); });

    var q = U.normalizeArabic(bkgSearch);
    var rows = all.filter(function (b) {
      if (bkgStateFilter !== 'ALL' && b.state !== bkgStateFilter) return false;
      if (q && U.normalizeArabic([b.booking_no, b.event_title, b.customer_name, b.item_name].join(' ')).indexOf(q) === -1) return false;
      return true;
    });

    var pills = [
      ['ALL', 'الكل'],
      ['CONFIRMED', 'مؤكد'],
      ['ON_HOLD', 'احتفاظ'],
      ['UNDER_REVIEW', 'مراجعة'],
      ['AWAITING_ALTERNATIVE', 'بديل'],
      ['IN_PROGRESS', 'تشغيل'],
      ['CLOSED', 'مغلق'],
      ['CANCELLED', 'ملغى']
    ];

    ctx.mount.innerHTML =
      '<div class="m3c-wrap">' +
        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              pills.map(function (p) {
                var cnt = p[0] === 'ALL' ? all.length : all.filter(function (x) { return x.state === p[0]; }).length;
                return '<button type="button" class="m3a-chip' + (bkgStateFilter === p[0] ? ' is-active' : '') + '" data-bsf="' + p[0] + '">' + p[1] + '<span class="m3a-chip-cnt">' + cnt + '</span></button>';
              }).join('') +
            '</div>' +
            '<div class="m3a-search" style="max-width:260px;"><input type="text" id="m3cBkgQ" placeholder="بحث برقم الحجز أو العميل أو القاعة..." value="' + U.esc(bkgSearch) + '"></div>' +
          '</div>' +

          '<table class="m3a-table">' +
            '<thead><tr><th style="width:13%">المرجع</th><th style="width:23%">المناسبة والعميل</th><th style="width:20%">القاعة والموعد</th><th style="width:16%">السعر والعربون</th><th style="width:18%">الحالة</th><th style="width:10%">إجراء</th></tr></thead>' +
            '<tbody>' +
            (rows.length ? rows.map(function (b) {
              var sm = P3.BOOKING_STATES[b.state] || { label: b.state, cls: 'm3a-b-muted' };
              var sh = P3.getShiftMeta(b.shift_id);
              var cd = b.state === 'ON_HOLD' ? P3.getHoldCountdown(b.hold_expires_at) : null;
              return '<tr>' +
                '<td><strong>' + U.esc(b.booking_no) + '</strong><div style="font-size:11px;color:#6c7a75;">' + U.esc(U.getBranchName(b.unit_id)) + '</div></td>' +
                '<td><div style="font-weight:700;color:#0c2f27;">' + U.esc(b.event_title) + '</div><div style="font-size:11.5px;color:#6c7a75;">' + U.esc(b.customer_name) + ' · ' + U.esc(b.expected_guests) + ' ضيف</div></td>' +
                '<td><div style="font-weight:700;">' + U.esc(b.item_name) + '</div><div style="font-size:11.5px;color:#6c7a75;">' + U.esc((b.event_start_at || '').slice(0, 10)) + ' · ' + U.esc(sh.label) + '</div></td>' +
                '<td><strong>' + U.esc(U.formatMoney(b.total_amount, b.currency_code)) + '</strong><div style="font-size:11px;color:#6c7a75;">عربون: ' + U.esc(U.formatMoney(b.deposit_paid || 0, b.currency_code)) + '</div></td>' +
                '<td><span class="m3a-badge ' + sm.cls + '">' + U.esc(sm.label) + '</span>' + (cd ? '<div style="margin-top:4px;"><span class="m3a-badge ' + (cd.urgent ? 'm3a-b-danger' : 'm3a-b-warn') + '">' + U.esc(cd.label) + '</span></div>' : '') + '</td>' +
                '<td><button type="button" class="m3a-kebab-btn" data-bkg-kebab="' + U.esc(b.id) + '">⋮</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="m3a-empty">لا توجد حجوزات مطابقة للتصفية الحالية.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    ctx.actionsSlot.querySelector('#m3cNewBkgBtn').addEventListener('click', async function () { P3.openQuickBookingModal(); });
    ctx.actionsSlot.querySelector('#m3cGoCalBtn').addEventListener('click', async function () { API.setState({ workspaceId: 'daily-bookings', pageId: 'calendar' }); });
    ctx.mount.querySelectorAll('[data-bsf]').forEach(function (b) {
      b.addEventListener('click', async function () { bkgStateFilter = b.getAttribute('data-bsf'); renderBookingsList(ctx); });
    });
    ctx.mount.querySelector('#m3cBkgQ').addEventListener('input', function (e) { bkgSearch = e.target.value; renderBookingsList(ctx); });

    ctx.mount.querySelectorAll('[data-bkg-kebab]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = btn.getAttribute('data-bkg-kebab');
        var b = (API.db.get('bookings') || []).find(function (x) { return x.id === id; });
        if (!b) return;
        UI.kebab(btn, [
          { label: 'إدارة دورة حياة الحجز (9 حالات)', onClick: function () { openLifecycleModal(b); } },
          { label: 'محرك البدائل الذكي', onClick: function () { openAlternativesModal(b); } },
          { label: 'الانتقال لعروض الأسعار', onClick: function () { API.setState({ workspaceId: 'daily-bookings', pageId: 'quotes' }); } },
          { label: 'الانتقال للعقود', onClick: function () { API.setState({ workspaceId: 'daily-bookings', pageId: 'contracts' }); } }
        ]);
      });
    });
  }

  /* --------------------------------------------------------------------------
   * SCREEN #06: HOLDS & ALTERNATIVES QUEUE (holds-alternatives)
   * -------------------------------------------------------------------------- */
  function renderHoldsAlternatives(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    P3.sweepExpiredHolds({ silent: true });
    ctx.actionsSlot.innerHTML =
      '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3cSweepBtn">فحص المنتهي الآن</button>' +
      '<button type="button" class="m3a-btn m3a-btn-primary" id="m3cHoldNewBtn">+ حجز باحتفاظ مؤقت</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var all = (API.db.get('bookings') || []).filter(function (b) { return b && b.booking_no && b.event_title && (br === 'ALL' || b.unit_id === br); });
    var holds = all.filter(function (b) { return b.state === 'ON_HOLD'; })
      .sort(function (a, b) { return new Date(a.hold_expires_at || 0).getTime() - new Date(b.hold_expires_at || 0).getTime(); });
    var alts = all.filter(function (b) { return b.state === 'AWAITING_ALTERNATIVE'; });
    var urgentCnt = holds.filter(function (h) { return P3.getHoldCountdown(h.hold_expires_at).urgent; }).length;

    ctx.mount.innerHTML =
      '<div class="m3c-wrap">' +
        '<div class="m3a-kpi-grid">' +
          '<div class="m3a-kpi" style="--m3a-accent:#b9935b"><div class="m3a-kpi-label">الاحتفاظات السارية</div><div class="m3a-kpi-val">' + holds.length + '</div><div class="m3a-kpi-sub">تحجز القاعة مؤقتاً حتى انتهاء المهلة</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#c93b2b"><div class="m3a-kpi-label">عاجل (أقل من 4 ساعات)</div><div class="m3a-kpi-val">' + urgentCnt + '</div><div class="m3a-kpi-sub">يحتاج تواصلاً فورياً مع العميل</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#184e8b"><div class="m3a-kpi-label">بدائل بانتظار رد العميل</div><div class="m3a-kpi-val">' + alts.length + '</div><div class="m3a-kpi-sub">لا تغلق التقويم حتى قبول العميل (Build 46)</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#0e6245"><div class="m3a-kpi-label">التحرير التلقائي</div><div class="m3a-kpi-val">مفعّل</div><div class="m3a-kpi-sub">يعيد الطلب تلقائياً إلى UNDER_REVIEW</div></div>' +
        '</div>' +

        '<div class="m3a-card">' +
          '<div class="m3a-card-head"><div class="m3a-card-title">طابور الاحتفاظات المؤقتة (مرتّب حسب الأقرب للانتهاء)</div></div>' +
          (holds.length ? '<div class="m3c-hold-grid">' + holds.map(function (h) {
            var cd = P3.getHoldCountdown(h.hold_expires_at);
            return '<div class="m3c-hold-card' + (cd.urgent ? ' is-urgent' : '') + '">' +
              '<div class="m3c-hold-head">' +
                '<div><strong style="font-size:14px;color:#0c2f27;">' + U.esc(h.event_title) + '</strong><div style="font-size:12px;color:#60706a;">' + U.esc(h.booking_no) + ' · ' + U.esc(h.customer_name) + '</div></div>' +
                '<span class="m3a-badge ' + (cd.urgent ? 'm3a-b-danger' : 'm3a-b-gold') + '">' + U.esc(cd.label) + '</span>' +
              '</div>' +
              '<div style="font-size:12.5px;color:#273b35;">' + U.esc(h.item_name) + ' · ' + U.esc((h.event_start_at || '').replace('T', ' ')) + '</div>' +
              '<div style="font-size:12px;color:#586863;display:flex;justify-content:space-between;">' +
                '<span>الإجمالي: <strong>' + U.esc(U.formatMoney(h.total_amount, h.currency_code)) + '</strong></span>' +
                '<span>التمديدات السابقة: ' + U.esc(h.hold_renewals || 0) + ' / 2</span>' +
              '</div>' +
              '<div style="display:flex;gap:7px;flex-wrap:wrap;padding-top:4px;">' +
                '<button type="button" class="m3a-btn m3a-btn-primary" data-h-confirm="' + U.esc(h.id) + '">تأكيد الحجز</button>' +
                '<button type="button" class="m3a-btn m3a-btn-gold" data-h-renew="' + U.esc(h.id) + '">تمديد +24 س</button>' +
                '<button type="button" class="m3a-btn m3a-btn-ghost" data-h-alt="' + U.esc(h.id) + '">بدائل</button>' +
                '<button type="button" class="m3a-btn m3a-btn-danger" data-h-rel="' + U.esc(h.id) + '">تحرير</button>' +
              '</div>' +
            '</div>';
          }).join('') + '</div>' : '<div class="m3a-empty">لا توجد احتفاظات مؤقتة سارية حالياً.</div>') +
        '</div>' +

        '<div class="m3a-card">' +
          '<div class="m3a-card-head"><div class="m3a-card-title">عروض المواعيد البديلة بانتظار رد العميل</div></div>' +
          (alts.length ? alts.map(function (b) {
            var ao = b.alt_offer || {};
            return '<div class="m3c-alt-card">' +
              '<div>' +
                '<div style="font-weight:800;color:#0c2f27;font-size:13.5px;">' + U.esc(b.event_title) + ' (' + U.esc(b.booking_no) + ')</div>' +
                '<div style="font-size:12px;color:#52615c;">البديل المقترح: <strong>' + U.esc(ao.item_name || b.item_name) + '</strong> في ' + U.esc((ao.start_at || '').replace('T', ' ')) + '</div>' +
              '</div>' +
              '<div style="display:flex;gap:7px;">' +
                '<button type="button" class="m3a-btn m3a-btn-primary" data-ao-acc="' + U.esc(b.id) + '">قبول العميل وتحويل لاحتفاظ</button>' +
                '<button type="button" class="m3a-btn m3a-btn-danger" data-ao-dec="' + U.esc(b.id) + '">رفض البديل</button>' +
              '</div>' +
            '</div>';
          }).join('') : '<div class="m3a-empty">لا توجد عروض بديلة معلّقة حالياً.</div>') +
        '</div>' +
      '</div>';

    ctx.actionsSlot.querySelector('#m3cSweepBtn').addEventListener('click', async function () {
      var res = P3.sweepExpiredHolds({ silent: true });
      API.toast(res.expiredCount ? ('تم تحرير ' + res.expiredCount + ' احتفاظ منتهي.') : 'جميع الاحتفاظات الحالية سارية المفعول.');
      renderHoldsAlternatives(ctx);
    });
    ctx.actionsSlot.querySelector('#m3cHoldNewBtn').addEventListener('click', async function () { P3.openQuickBookingModal({ state: 'ON_HOLD' }); });

    ctx.mount.querySelectorAll('[data-h-confirm]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var b = (API.db.get('bookings') || []).find(function (x) { return x.id === btn.getAttribute('data-h-confirm'); });
        if (b) openLifecycleModal(b);
      });
    });
    ctx.mount.querySelectorAll('[data-h-alt]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var b = (API.db.get('bookings') || []).find(function (x) { return x.id === btn.getAttribute('data-h-alt'); });
        if (b) openAlternativesModal(b);
      });
    });
    ctx.mount.querySelectorAll('[data-h-renew]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-h-renew');
        var b = (API.db.get('bookings') || []).find(function (x) { return x.id === id; });
        if (!b) return;
        if (Number(b.hold_renewals || 0) >= 2 && !API.can('approve')) {
          API.toast('تم بلوغ الحد الأقصى للتمديد (2). يلزم صلاحية اعتماد.');
          return;
        }
        var r = await updateBookingById(b.id, b.row_version, function (bk) {
          var baseMs = Math.max(Date.now(), new Date(bk.hold_expires_at || Date.now()).getTime());
          bk.hold_expires_at = new Date(baseMs + 24 * 3600000).toISOString();
          bk.hold_renewals = Number(bk.hold_renewals || 0) + 1;
          return bk;
        });
        if (r.ok) {
          P3.logAudit('HOLD_RENEWED', b.booking_no, 'تمديد مهلة الاحتفاظ +24 ساعة (تمديد #' + r.booking.hold_renewals + ')');
          API.toast('تم تمديد مهلة الاحتفاظ للحجز ' + b.booking_no + ' لمدة 24 ساعة.');
        }
      });
    });
    ctx.mount.querySelectorAll('[data-h-rel]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-h-rel');
        var b = (API.db.get('bookings') || []).find(function (x) { return x.id === id; });
        if (!b) return;
        UI.confirmDialog({ title: 'تحرير الاحتفاظ المؤقت', message: 'هل تريد تحرير الاحتفاظ للحجز ' + b.booking_no + ' وإعادته إلى قيد المراجعة؟', confirmLabel: 'تحرير الآن', danger: true }).then(async function (ok) {
          if (!ok) return;
          var r = await updateBookingById(b.id, b.row_version, function (bk) { bk.state = 'UNDER_REVIEW'; bk.hold_expires_at = null; return bk; });
          if (r.ok) { P3.logAudit('HOLD_RELEASED', b.booking_no, 'تحرير الاحتفاظ من شاشة الاحتفاظات'); API.toast('تم تحرير الاحتفاظ بنجاح.'); }
        });
      });
    });
    ctx.mount.querySelectorAll('[data-ao-acc]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var b = (API.db.get('bookings') || []).find(function (x) { return x.id === btn.getAttribute('data-ao-acc'); });
        if (!b || !b.alt_offer) return;
        var ao = b.alt_offer;
        var ov = P3.checkOverlap({ itemId: ao.item_id, startDt: ao.start_at, endDt: ao.end_at, excludeBookingId: b.id });
        if (!ov.ok) { API.toast('تعارض 409: الموعد البديل لم يعد متاحاً.'); return; }
        var r = await updateBookingById(b.id, b.row_version, function (bk) {
          bk.item_id = ao.item_id;
          bk.item_name = ao.item_name;
          bk.event_start_at = ao.start_at;
          bk.event_end_at = ao.end_at;
          bk.state = 'ON_HOLD';
          bk.hold_expires_at = U.addHoursIso(24);
          bk.alt_offer = null;
          return bk;
        });
        if (r.ok) { P3.logAudit('ALTERNATIVE_ACCEPTED', b.booking_no, 'قبول العميل للبديل وتفعيل الاحتفاظ'); API.toast('تم قبول البديل وتحويل الحجز لاحتفاظ ساري.'); }
      });
    });
    ctx.mount.querySelectorAll('[data-ao-dec]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var b = (API.db.get('bookings') || []).find(function (x) { return x.id === btn.getAttribute('data-ao-dec'); });
        if (!b) return;
        var r = await updateBookingById(b.id, b.row_version, function (bk) { bk.state = 'UNDER_REVIEW'; bk.alt_offer = null; return bk; });
        if (r.ok) { P3.logAudit('ALTERNATIVE_DECLINED', b.booking_no, 'رفض البديل وإعادة الطلب للمراجعة'); API.toast('تم تسجيل رفض البديل وإعادة الحجز للمراجعة.'); }
      });
    });
  }

  API.registerScreen('bookings-list', renderBookingsList);
  API.registerScreen('holds-alternatives', renderHoldsAlternatives);
})(window);
