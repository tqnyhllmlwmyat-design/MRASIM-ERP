/* ============================================================================
 * MRASIM ERP — Module 03D: CRM Customer Profiles & SLA Complaints Tracker
 * Screens: #07 customers | #08 complaints
 * Namespace: m3d- | Style ID: mrasim-mod-03d-style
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
    if (document.getElementById('mrasim-mod-03d-style')) return;
    var css = [
      '.m3d-wrap{display:flex;flex-direction:column;gap:16px;direction:rtl;}',
      '.m3d-ltv-list{display:flex;gap:5px;flex-wrap:wrap;}',
      '.m3d-ltv-pill{font-size:11px;font-weight:800;padding:2px 8px;border-radius:7px;background:#f4f1e7;color:#0c2f27;border:1px solid #e3decb;font-variant-numeric:tabular-nums;}',
      '.m3d-sla-ok{background:#e7f6ee;color:#0e6245;}',
      '.m3d-sla-warn{background:#fef5e4;color:#9a5b08;}',
      '.m3d-sla-breach{background:#fdecec;color:#b42318;font-weight:800;}',
      '.m3d-prof-sec{background:#fdfcf9;border:1px solid #ece8dc;border-radius:12px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'mrasim-mod-03d-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function isValidYemenPhone(raw) {
    var clean = String(raw || '').replace(/[\s\-()]/g, '');
    return /^(\+967|00967|967)?(7[01378]\d{7}|0?[1-7]\d{6})$/.test(clean);
  }

  function normalizeYemenPhone(raw) {
    var clean = String(raw || '').replace(/[\s\-()]/g, '');
    if (clean.indexOf('00967') === 0) clean = '+967' + clean.slice(5);
    else if (clean.indexOf('967') === 0) clean = '+967' + clean.slice(3);
    else if (clean.indexOf('+967') !== 0) clean = '+967' + clean.replace(/^0+/, '');
    return clean.replace(/^\+9670+/,'+967');
  }

  function computeCustomerLtv(customerId) {
    var bookings = (API.db.get('bookings') || []).filter(function (b) {
      return b.customer_id === customerId && b.state !== 'CANCELLED' && b.state !== 'UNAVAILABLE';
    });
    var totals = {};
    bookings.forEach(function (b) {
      var cur = b.currency_code || 'YER-OLD';
      totals[cur] = (totals[cur] || 0) + Number(b.total_amount || 0);
    });
    return { count: bookings.length, byCurrency: totals, bookings: bookings };
  }

  /* --------------------------------------------------------------------------
   * SCREEN #07: CRM CUSTOMERS (customers)
   * -------------------------------------------------------------------------- */
  var custSegFilter = 'ALL';
  var custSearch = '';

  function openCustomerModal(existing) {
    var isEdit = !!existing;
    var branches = U.getBranches();
    var selBranch = (existing && existing.unit_id) || branches[0].id;
    var selSeg = (existing && existing.segment) || 'REGULAR';
    var selCur = (existing && existing.preferred_currency) || 'YER-OLD';

    UI.modal({
      title: isEdit ? ('تعديل ملف العميل — ' + existing.name) : 'إضافة عميل جديد (سجل CRM)',
      subtitle: 'يدعم التحقق من أرقام الهاتف اليمنية (+967) وتصنيف الشرائح وعزل عملة LTV',
      bodyHtml:
        '<div class="m3a-fgrid">' +
          '<div class="m3a-field is-full"><label>اسم العميل / الجهة</label><input type="text" class="m3a-input" id="m3dName" value="' + U.esc(existing ? existing.name : '') + '" placeholder="مثال: أ. محمد علي أو شركة..."></div>' +
          '<div class="m3a-field"><label>رقم الهاتف اليمني (+967)</label><input type="text" class="m3a-input" id="m3dPhone" value="' + U.esc(existing ? existing.phone_e164 : '+96777') + '" placeholder="+967771234567"></div>' +
          '<div class="m3a-field"><label>الشريحة</label>' +
            UI.dropdownHtml('c_seg', [
              { value: 'REGULAR', label: 'عميل عادي (REGULAR)' },
              { value: 'VIP', label: 'كبار الشخصيات (VIP)' },
              { value: 'CORPORATE', label: 'شركات ومؤسسات (CORPORATE)' }
            ], selSeg) +
          '</div>' +
          '<div class="m3a-field"><label>الفرع الأساسي</label>' +
            UI.dropdownHtml('c_br', branches.map(function (b) { return { value: b.id, label: b.name }; }), selBranch) +
          '</div>' +
          '<div class="m3a-field"><label>العملة المفضلة</label>' +
            UI.dropdownHtml('c_cur', [
              { value: 'YER-OLD', label: 'ريال يمني قديم (YER-OLD)' }, { value: 'YER-NEW', label: 'ريال يمني جديد (YER-NEW)' },
              { value: 'SAR', label: 'ريال سعودي (SAR)' },
              { value: 'USD', label: 'دولار أمريكي (USD)' }
            ], selCur) +
          '</div>' +
          '<div class="m3a-field"><label>رقم الهوية / السجل التجاري</label><input type="text" class="m3a-input" id="m3dCr" value="' + U.esc(existing ? existing.national_id_or_cr : '') + '"></div>' +
          '<div class="m3a-field"><label>اسم الشركة (اختياري)</label><input type="text" class="m3a-input" id="m3dComp" value="' + U.esc(existing ? existing.company_name : '') + '"></div>' +
          '<div class="m3a-field is-full"><label>ملاحظات CRM وتفضيلات العميل</label><textarea class="m3a-textarea" id="m3dNotes">' + U.esc(existing ? existing.crm_notes : '') + '</textarea></div>' +
        '</div>',
      onMount: function (el) {
        UI.bindDropdowns(el, {
          c_seg: function (v) { selSeg = v; },
          c_br: function (v) { selBranch = v; },
          c_cur: function (v) { selCur = v; }
        });
      },
      actions: [
        { label: 'إلغاء', variant: 'ghost', onClick: async function (c) { c.close(); } },
        {
          label: isEdit ? 'حفظ التعديلات' : 'إضافة العميل',
          variant: 'primary',
          onClick: async function (c) {
            var name = (c.el.querySelector('#m3dName').value || '').trim();
            var phone = (c.el.querySelector('#m3dPhone').value || '').trim();
            if (!name) return c.setError('أدخل اسم العميل أو الجهة.');
            if (!isValidYemenPhone(phone)) return c.setError('رقم الهاتف غير صالح. يرجى إدخال رقم يمني صحيح بصيغة +967 (مثل +967771234567).');
            var normPhone = normalizeYemenPhone(phone);
            await API.db.command('customer.save',{name,phone_e164:normPhone,segment:selSeg,unit_id:selBranch,preferred_currency:selCur,
              national_id_or_cr:(c.el.querySelector('#m3dCr').value||'').trim(),company_name:(c.el.querySelector('#m3dComp').value||'').trim(),
              crm_notes:(c.el.querySelector('#m3dNotes').value||'').trim()},isEdit?existing.id:undefined,isEdit?Number(existing.row_version):undefined);
            API.toast('تم حفظ ملف العميل بنجاح.');
            return true;
          }
        }
      ]
    });
  }

  function openCustomerProfileModal(cust) {
    var ltv = computeCustomerLtv(cust.id);
    var comps = (API.db.get('complaints') || []).filter(function (c) { return c.customer_id === cust.id; });
    var ltvHtml = Object.keys(ltv.byCurrency).length
      ? Object.keys(ltv.byCurrency).map(function (cur) { return '<span class="m3d-ltv-pill">' + U.esc(U.formatMoney(ltv.byCurrency[cur], cur)) + '</span>'; }).join('')
      : '<span class="m3a-badge m3a-b-muted">لا توجد مبالغ مسجلة بعد</span>';

    UI.modal({
      title: 'ملف العميل — ' + cust.name,
      subtitle: cust.id + ' · ' + cust.phone_e164 + ' · ' + U.getBranchName(cust.unit_id),
      size: 'lg',
      trackDirty: false,
      bodyHtml:
        '<div class="m3d-prof-sec">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">' +
            '<div><strong>القيمة الإجمالية (LTV معزولة بالعملة):</strong></div>' +
            '<div class="m3d-ltv-list">' + ltvHtml + '</div>' +
          '</div>' +
          '<div style="font-size:12.5px;color:#52615c;">الهوية/السجل: ' + U.esc(cust.national_id_or_cr || '-') + ' · العملة المفضلة: <strong>' + U.esc(cust.preferred_currency) + '</strong></div>' +
          '<div style="font-size:12.5px;color:#273b35;">ملاحظات: ' + U.esc(cust.crm_notes || 'لا توجد ملاحظات') + '</div>' +
        '</div>' +
        '<div class="m3d-prof-sec">' +
          '<strong style="font-size:13.5px;color:#0c2f27;">سجل حجوزات العميل (' + ltv.bookings.length + ')</strong>' +
          (ltv.bookings.length ? ltv.bookings.map(function (b) {
            return '<div style="display:flex;justify-content:space-between;font-size:12.5px;padding:6px 0;border-bottom:1px solid #f0ede4;">' +
              '<span><strong>' + U.esc(b.booking_no) + '</strong> — ' + U.esc(b.event_title) + ' (' + U.esc((b.event_start_at || '').slice(0, 10)) + ')</span>' +
              '<strong>' + U.esc(U.formatMoney(b.total_amount, b.currency_code)) + '</strong>' +
            '</div>';
          }).join('') : '<div style="font-size:12px;color:#6c7a75;">لا توجد حجوزات لهذا العميل بعد.</div>') +
        '</div>' +
        '<div class="m3d-prof-sec">' +
          '<strong style="font-size:13.5px;color:#0c2f27;">الشكاوى المرتبطة (' + comps.length + ')</strong>' +
          (comps.length ? comps.map(function (cm) {
            return '<div style="font-size:12.5px;"><strong>' + U.esc(cm.ticket_no) + '</strong>: ' + U.esc(cm.title) + ' (' + U.esc(cm.state) + ')</div>';
          }).join('') : '<div style="font-size:12px;color:#6c7a75;">سجل نظيف بدون شكاوى.</div>') +
        '</div>',
      actions: [
        { label: 'إغلاق', variant: 'ghost', onClick: async function (c) { c.close(); } },
        {
          label: '+ حجز جديد لهذا العميل',
          variant: 'primary',
          onClick: async function (c) {
            c.close();
            P3.openQuickBookingModal({ customer_id: cust.id, unit_id: cust.unit_id });
          }
        }
      ]
    });
  }

  function renderCustomers(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    ctx.actionsSlot.innerHTML = '<button type="button" class="m3a-btn m3a-btn-primary" id="m3dAddCustBtn">+ عميل جديد</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var all = U.getCustomers({ branchId: br });
    var rows = U.getCustomers({ branchId: br, segment: custSegFilter, q: custSearch });

    var segMap = {
      VIP: { t: 'VIP', c: 'm3a-b-gold' },
      CORPORATE: { t: 'شركات', c: 'm3a-b-info' },
      REGULAR: { t: 'عادي', c: 'm3a-b-muted' }
    };

    ctx.mount.innerHTML =
      '<div class="m3d-wrap">' +
        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل'], ['VIP', 'كبار الشخصيات VIP'], ['CORPORATE', 'شركات'], ['REGULAR', 'عادي']].map(function (p) {
                var cnt = p[0] === 'ALL' ? all.length : all.filter(function (x) { return x.segment === p[0]; }).length;
                return '<button type="button" class="m3a-chip' + (custSegFilter === p[0] ? ' is-active' : '') + '" data-csf="' + p[0] + '">' + p[1] + '<span class="m3a-chip-cnt">' + cnt + '</span></button>';
              }).join('') +
            '</div>' +
            '<div class="m3a-search" style="max-width:260px;"><input type="text" id="m3dCustQ" placeholder="بحث بالاسم أو الهاتف +967..." value="' + U.esc(custSearch) + '"></div>' +
          '</div>' +

          '<table class="m3a-table">' +
            '<thead><tr><th style="width:26%">العميل والجهة</th><th style="width:16%">الهاتف (+967)</th><th style="width:12%">الشريحة</th><th style="width:24%">القيمة (LTV معزولة بالعملة)</th><th style="width:12%">الحجوزات</th><th style="width:10%">إجراء</th></tr></thead>' +
            '<tbody>' +
            (rows.length ? rows.map(function (c) {
              var sm = segMap[c.segment] || { t: c.segment, c: 'm3a-b-muted' };
              var ltv = computeCustomerLtv(c.id);
              var ltvPills = Object.keys(ltv.byCurrency).length
                ? Object.keys(ltv.byCurrency).map(function (cur) { return '<span class="m3d-ltv-pill">' + U.esc(U.formatMoney(ltv.byCurrency[cur], cur)) + '</span>'; }).join('')
                : '<span style="font-size:11.5px;color:#7a8883;">—</span>';
              return '<tr>' +
                '<td><strong style="color:#0c2f27;">' + U.esc(c.name) + '</strong><div style="font-size:11px;color:#6c7a75;">' + U.esc(c.id) + ' · ' + U.esc(U.getBranchName(c.unit_id)) + '</div></td>' +
                '<td style="direction:ltr;text-align:right;font-variant-numeric:tabular-nums;font-weight:700;">' + U.esc(c.phone_e164) + '</td>' +
                '<td><span class="m3a-badge ' + sm.c + '">' + U.esc(sm.t) + '</span></td>' +
                '<td><div class="m3d-ltv-list">' + ltvPills + '</div></td>' +
                '<td><strong>' + ltv.count + '</strong> حجز</td>' +
                '<td><button type="button" class="m3a-kebab-btn" data-cust-kebab="' + U.esc(c.id) + '">⋮</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="m3a-empty">لا يوجد عملاء مطابقون.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    ctx.actionsSlot.querySelector('#m3dAddCustBtn').addEventListener('click', function () { openCustomerModal(null); });
    ctx.mount.querySelectorAll('[data-csf]').forEach(function (b) {
      b.addEventListener('click', function () { custSegFilter = b.getAttribute('data-csf'); renderCustomers(ctx); });
    });
    ctx.mount.querySelector('#m3dCustQ').addEventListener('input', function (e) { custSearch = e.target.value; renderCustomers(ctx); });
    ctx.mount.querySelectorAll('[data-cust-kebab]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var cust = (API.db.get('customers') || []).find(function (x) { return x.id === btn.getAttribute('data-cust-kebab'); });
        if (!cust) return;
        UI.kebab(btn, [
          { label: '+ حجز جديد لهذا العميل (1-Click)', onClick: function () { P3.openQuickBookingModal({ customer_id: cust.id, unit_id: cust.unit_id }); } },
          { label: 'عرض ملف CRM الكامل وسجل الحجوزات', onClick: function () { openCustomerProfileModal(cust); } },
          { label: 'تعديل البيانات', onClick: function () { openCustomerModal(cust); } }
        ]);
      });
    });
  }

  /* --------------------------------------------------------------------------
   * SCREEN #08: SLA COMPLAINTS TRACKER (complaints)
   * -------------------------------------------------------------------------- */
  var cmpFilter = 'ALL';

  function getSlaBadge(cmp) {
    if (cmp.state === 'RESOLVED' || cmp.state === 'CLOSED') return { cls: 'm3d-sla-ok', label: 'تمت المعالجة' };
    var ms = new Date(cmp.due_at || 0).getTime() - Date.now();
    if (ms <= 0) return { cls: 'm3d-sla-breach', label: 'متجاوز SLA ⚠' };
    var hrs = Math.round(ms / 3600000 * 10) / 10;
    return { cls: hrs < 2 ? 'm3d-sla-warn' : 'm3d-sla-ok', label: 'متبقي ' + hrs + ' س' };
  }

  function openNewComplaintModal() {
    var bookings = API.db.get('bookings') || [];
    var selBkg = bookings[0] ? bookings[0].id : '';
    var selCat = 'تكييف وكهرباء';
    var selSev = 'HIGH';

    UI.modal({
      title: 'تسجيل شكوى عميل جديدة (تتبع SLA)',
      subtitle: 'تربط الشكوى مباشرة بالحجز وتفعّل عداد مهلة الاستجابة حسب الأولوية',
      bodyHtml:
        '<div class="m3a-fgrid">' +
          '<div class="m3a-field is-full"><label>الحجز المرتبط</label>' +
            UI.dropdownHtml('cmp_bkg', bookings.map(function (b) { return { value: b.id, label: b.booking_no + ' — ' + b.event_title, sub: b.customer_name }; }), selBkg) +
          '</div>' +
          '<div class="m3a-field"><label>التصنيف</label>' +
            UI.dropdownHtml('cmp_cat', ['تكييف وكهرباء', 'صوتيات', 'ضيافة', 'نظافة', 'تعامل واستقبال', 'مالي'].map(function (x) { return { value: x, label: x }; }), selCat) +
          '</div>' +
          '<div class="m3a-field"><label>درجة الخطورة (SLA)</label>' +
            UI.dropdownHtml('cmp_sev', [
              { value: 'CRITICAL', label: 'حرج (SLA 4 ساعات)' },
              { value: 'HIGH', label: 'مرتفع (SLA 12 ساعة)' },
              { value: 'MEDIUM', label: 'متوسط (SLA 24 ساعة)' },
              { value: 'LOW', label: 'منخفض (SLA 72 ساعة)' }
            ], selSev) +
          '</div>' +
          '<div class="m3a-field is-full"><label>عنوان الشكوى</label><input type="text" class="m3a-input" id="m3dCmpTitle" placeholder="ملخص واضح للمشكلة..."></div>' +
          '<div class="m3a-field is-full"><label>التفاصيل</label><textarea class="m3a-textarea" id="m3dCmpDesc"></textarea></div>' +
        '</div>',
      onMount: function (el) {
        UI.bindDropdowns(el, {
          cmp_bkg: function (v) { selBkg = v; },
          cmp_cat: function (v) { selCat = v; },
          cmp_sev: function (v) { selSev = v; }
        });
      },
      actions: [
        { label: 'إلغاء', variant: 'ghost', onClick: async function (c) { c.close(); } },
        {
          label: 'تسجيل الشكوى',
          variant: 'primary',
          onClick: async function (c) {
            var title = (c.el.querySelector('#m3dCmpTitle').value || '').trim();
            if (!title) return c.setError('أدخل عنوان الشكوى.');
            var bkg = bookings.find(function (b) { return b.id === selBkg; }) || {};
            await API.db.command('complaint.save',{booking_id:bkg.id||null,unit_id:bkg.unit_id||API.getState().branchId,
              category:selCat,severity:selSev,summary:title+'\n'+(c.el.querySelector('#m3dCmpDesc').value||'').trim()});
            API.toast('تم تسجيل الشكوى بنجاح.');
            return true;
          }
        }
      ]
    });
  }

  function openResolveComplaintModal(cmp) {
    var selState = cmp.state === 'OPEN' ? 'INVESTIGATING' : cmp.state;
    var saved=String(cmp.resolution_summary||'').split('\n');
    var savedComp=cmp.compensation?null:saved.at(-1)?.match(/^التعويض المقترح: (NONE|DISCOUNT|VOUCHER|REFUND)$/);
    var selComp = cmp.compensation || savedComp?.[1] || 'NONE';
    if(savedComp)saved.pop();

    UI.modal({
      title: 'معالجة الشكوى — ' + cmp.ticket_no,
      subtitle: cmp.title + ' (' + cmp.booking_no + ')',
      bodyHtml:
        '<div class="m3a-fgrid">' +
          '<div class="m3a-field"><label>الحالة الجديدة</label>' +
            UI.dropdownHtml('res_st', [
              { value: 'INVESTIGATING', label: 'قيد التحقيق والمعالجة' },
              { value: 'AWAITING_CUSTOMER', label: 'بانتظار رد العميل' },
              { value: 'RESOLVED', label: 'تم الحل (يتطلب السبب والملخص)' },
              { value: 'CLOSED', label: 'مغلقة نهائياً' }
            ], selState) +
          '</div>' +
          '<div class="m3a-field"><label>التعويض المقترح</label>' +
            UI.dropdownHtml('res_comp', [
              { value: 'NONE', label: 'بدون تعويض مالي' },
              { value: 'DISCOUNT', label: 'خصم ترضية (5%)' },
              { value: 'VOUCHER', label: 'قسيمة خدمات إضافية' },
              { value: 'REFUND', label: 'طلب استرداد جزئي (يربط بالمالية)' }
            ], selComp) +
          '</div>' +
          '<div class="m3a-field is-full"><label>السبب الجذري (Root Cause)</label><input type="text" class="m3a-input" id="m3dRoot" value="' + U.esc(cmp.root_cause || (savedComp?saved.shift():'') || '') + '"></div>' +
          '<div class="m3a-field is-full"><label>ملخص الحل والإجراء التصحيحي</label><textarea class="m3a-textarea" id="m3dSum">' + U.esc(saved.join('\n')) + '</textarea></div>' +
        '</div>',
      onMount: function (el) {
        UI.bindDropdowns(el, { res_st: function (v) { selState = v; }, res_comp: function (v) { selComp = v; } });
      },
      actions: [
        { label: 'إلغاء', variant: 'ghost', onClick: async function (c) { c.close(); } },
        {
          label: 'حفظ التحديث',
          variant: 'primary',
          onClick: async function (c) {
            var root = (c.el.querySelector('#m3dRoot').value || '').trim();
            var sum = (c.el.querySelector('#m3dSum').value || '').trim();
            if ((selState === 'RESOLVED' || selState === 'CLOSED') && (!root || !sum)) {
              return c.setError('يجب إدخال السبب الجذري وملخص الحل قبل إغلاق الشكوى.');
            }
            const state={INVESTIGATING:'IN_PROGRESS',AWAITING_CUSTOMER:'ESCALATED',RESOLVED:'RESOLVED',CLOSED:'CLOSED'}[selState];
            await API.db.command('complaint.save',{state,resolution:{root_cause:root,summary:sum,compensation_proposed:selComp}},cmp.id,Number(cmp.row_version));
            API.toast('تم تحديث الشكوى بنجاح.');
            return true;
          }
        }
      ]
    });
  }

  function renderComplaints(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    ctx.actionsSlot.innerHTML = '<button type="button" class="m3a-btn m3a-btn-primary" id="m3dNewCmpBtn">+ تسجيل شكوى</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var all = (API.db.get('complaints') || []).filter(function (c) { return br === 'ALL' || c.unit_id === br; });
    var rows = all.filter(function (c) {
      if (cmpFilter === 'OPEN') return c.state !== 'RESOLVED' && c.state !== 'CLOSED';
      if (cmpFilter === 'RESOLVED') return c.state === 'RESOLVED' || c.state === 'CLOSED';
      return true;
    });

    var sevMap = {
      CRITICAL: { t: 'حرج', c: 'm3a-b-danger' },
      HIGH: { t: 'مرتفع', c: 'm3a-b-warn' },
      MEDIUM: { t: 'متوسط', c: 'm3a-b-info' },
      LOW: { t: 'منخفض', c: 'm3a-b-muted' }
    };

    ctx.mount.innerHTML =
      '<div class="m3d-wrap">' +
        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل', all.length], ['OPEN', 'مفتوحة للمتابعة', all.filter(function (x) { return x.state !== 'RESOLVED' && x.state !== 'CLOSED'; }).length], ['RESOLVED', 'محلولة ومغلقة', all.filter(function (x) { return x.state === 'RESOLVED' || x.state === 'CLOSED'; }).length]].map(function (p) {
                return '<button type="button" class="m3a-chip' + (cmpFilter === p[0] ? ' is-active' : '') + '" data-cmf="' + p[0] + '">' + p[1] + '<span class="m3a-chip-cnt">' + p[2] + '</span></button>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<table class="m3a-table">' +
            '<thead><tr><th style="width:14%">التذكرة والحجز</th><th style="width:28%">الشكوى والتصنيف</th><th style="width:16%">العميل</th><th style="width:14%">الأولوية و SLA</th><th style="width:18%">الحالة</th><th style="width:10%">إجراء</th></tr></thead>' +
            '<tbody>' +
            (rows.length ? rows.map(function (c) {
              var sv = sevMap[c.severity] || { t: c.severity, c: 'm3a-b-muted' };
              var sla = getSlaBadge(c);
              return '<tr>' +
                '<td><strong>' + U.esc(c.ticket_no) + '</strong><div style="font-size:11px;color:#6c7a75;">' + U.esc(c.booking_no) + '</div></td>' +
                '<td><div style="font-weight:700;color:#0c2f27;">' + U.esc(c.title) + '</div><div style="font-size:11.5px;color:#6c7a75;">' + U.esc(c.category) + ' · ' + U.esc(c.owner_name) + '</div></td>' +
                '<td>' + U.esc(c.customer_name) + '</td>' +
                '<td><span class="m3a-badge ' + sv.c + '">' + U.esc(sv.t) + '</span><div style="margin-top:4px;"><span class="m3a-badge ' + sla.cls + '">' + U.esc(sla.label) + '</span></div></td>' +
                '<td><span class="m3a-badge ' + (c.state === 'RESOLVED' || c.state === 'CLOSED' ? 'm3a-b-ok' : 'm3a-b-warn') + '">' + U.esc(c.state) + '</span></td>' +
                '<td><button type="button" class="m3a-kebab-btn" data-cmp-kebab="' + U.esc(c.id) + '">⋮</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="m3a-empty">لا توجد شكاوى في هذا التصنيف.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    ctx.actionsSlot.querySelector('#m3dNewCmpBtn').addEventListener('click', openNewComplaintModal);
    ctx.mount.querySelectorAll('[data-cmf]').forEach(function (b) {
      b.addEventListener('click', function () { cmpFilter = b.getAttribute('data-cmf'); renderComplaints(ctx); });
    });
    ctx.mount.querySelectorAll('[data-cmp-kebab]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var cmp = (API.db.get('complaints') || []).find(function (x) { return x.id === btn.getAttribute('data-cmp-kebab'); });
        if (!cmp) return;
        UI.kebab(btn, [
          { label: 'تحديث الحالة / تسجيل الحل (SLA)', onClick: function () { openResolveComplaintModal(cmp); } },
          { label: 'الانتقال لسجل الحجوزات', onClick: function () { API.setState({ workspaceId: 'daily-bookings', pageId: 'bookings-list' }); } }
        ]);
      });
    });
  }

  API.registerScreen('customers', renderCustomers);
  API.registerScreen('complaints', renderComplaints);
})(window);
