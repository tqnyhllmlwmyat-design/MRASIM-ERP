/* ============================================================================
 * MRASIM ERP — Module 03B: Interactive Availability Calendar & Blackout Blocks
 * Screens: #04 calendar | #09 calendar-blocks
 * Namespace: m3b- | Style ID: mrasim-mod-03b-style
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
    if (document.getElementById('mrasim-mod-03b-style')) return;
    var css = [
      '.m3b-wrap{display:flex;flex-direction:column;gap:16px;direction:rtl;}',
      '.m3b-cal-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}',
      '.m3b-cal-nav{display:flex;align-items:center;gap:8px;}',
      '.m3b-month-lbl{font-size:16px;font-weight:800;color:#0c2f27;min-width:160px;text-align:center;}',
      '.m3b-legend{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:11.5px;color:#52615c;}',
      '.m3b-leg-item{display:inline-flex;align-items:center;gap:5px;font-weight:700;}',
      '.m3b-dot{width:10px;height:10px;border-radius:3px;display:inline-block;}',
      '.m3b-dot-free{background:#e7f6ee;border:1px solid #9dd6b8;}',
      '.m3b-dot-conf{background:#153d34;}',
      '.m3b-dot-hold{background:#b9935b;}',
      '.m3b-dot-blk{background:#c93b2b;}',
      '.m3b-dot-part{background:#f59e0b;}',
      '.m3b-grid-head{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin-bottom:6px;}',
      '.m3b-wday{text-align:center;font-size:12px;font-weight:800;color:#4f605b;padding:6px 4px;background:#f7f5ee;border-radius:8px;}',
      '.m3b-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;}',
      '@media(max-width:780px){.m3b-grid,.m3b-grid-head{gap:4px;}}',
      '.m3b-cell{min-height:84px;border:1px solid #e7e3d8;border-radius:11px;padding:7px;background:#fff;cursor:pointer;display:flex;flex-direction:column;justify-content:space-between;transition:all .14s;}',
      '.m3b-cell:hover{border-color:#153d34;box-shadow:0 3px 10px rgba(12,47,39,.08);}',
      '.m3b-cell.is-out{opacity:.38;background:#faf9f5;}',
      '.m3b-cell.is-today{border-color:#b9935b;background:#fffdf7;}',
      '.m3b-cell.is-selected{border:2px solid #0c2f27;background:#f3faf6;}',
      '.m3b-day-num{font-size:12.5px;font-weight:800;color:#0c2f27;display:flex;align-items:center;justify-content:space-between;}',
      '.m3b-shifts{display:flex;flex-direction:column;gap:3px;margin-top:4px;}',
      '.m3b-sh-bar{font-size:10px;font-weight:700;padding:2px 5px;border-radius:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.m3b-sh-free{background:#eef8f2;color:#146c43;}',
      '.m3b-sh-conf{background:#153d34;color:#fffdf9;}',
      '.m3b-sh-hold{background:#f7ebd4;color:#7e5719;border:1px solid rgba(185,147,91,.4);}',
      '.m3b-sh-blk{background:#fdecec;color:#b42318;border:1px dashed #e58a83;}',
      '.m3b-sh-part{background:#fef3c7;color:#92400e;}',
      '.m3b-day-panel{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}',
      '@media(max-width:860px){.m3b-day-panel{grid-template-columns:1fr;}}',
      '.m3b-shift-card{border:1px solid #e4dfd2;border-radius:14px;padding:14px;background:#fdfcf9;display:flex;flex-direction:column;gap:10px;justify-content:space-between;}',
      '.m3b-shift-head{display:flex;align-items:center;justify-content:space-between;gap:8px;}',
      '.m3b-buf-pill{font-size:11px;color:#6c7a75;background:#f3f1ea;padding:4px 8px;border-radius:8px;display:inline-flex;align-items:center;gap:4px;}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'mrasim-mod-03b-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  var AR_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  var AR_DAYS = ['السبت','الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'];

  var calYear = new Date().getFullYear();
  var calMonth = new Date().getMonth();
  var calSelectedDate = U.toLocalDtStr(new Date()).slice(0, 10);
  var calItemId = '';

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function ymd(y, m, d) { return y + '-' + pad2(m + 1) + '-' + pad2(d); }

  function classifySlot(itemId, dateStr, shift) {
    var startDt = dateStr + 'T' + shift.start;
    var endDt = dateStr + 'T' + shift.end;
    var ov = P3.checkOverlap({ itemId: itemId, startDt: startDt, endDt: endDt });
    if (ov.ok) return { kind: 'FREE', cls: 'm3b-sh-free', label: shift.label + ' · متاح', ov: ov };
    var first = ov.conflicts[0];
    if (first.type === 'BLOCK') return { kind: 'BLOCK', cls: 'm3b-sh-blk', label: shift.label + ' · محظور', ov: ov, conflict: first };
    if (first.type === 'PARENT_CHILD') return { kind: 'PARTIAL', cls: 'm3b-sh-part', label: shift.label + ' · قفل هرمي', ov: ov, conflict: first };
    if (first.type === 'HOLD') return { kind: 'HOLD', cls: 'm3b-sh-hold', label: shift.label + ' · احتفاظ', ov: ov, conflict: first };
    return { kind: 'BOOKED', cls: 'm3b-sh-conf', label: shift.label + ' · مؤكد', ov: ov, conflict: first };
  }

  /* --------------------------------------------------------------------------
   * SCREEN #04: INTERACTIVE AVAILABILITY CALENDAR (calendar)
   * -------------------------------------------------------------------------- */
  function renderCalendar(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    P3.sweepExpiredHolds({ silent: true });

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var halls = U.getCatalogItems({ branchId: br, activeOnly: true }).filter(function (x) {
      return x.item_kind === 'HALL' || x.item_kind === 'HALL_SECTION';
    });
    if (!halls.length) halls = U.getCatalogItems({ activeOnly: true }).filter(function (x) { return x.item_kind === 'HALL' || x.item_kind === 'HALL_SECTION'; });
    if (!calItemId || !halls.some(function (x) { return x.id === calItemId; })) {
      calItemId = halls[0] ? halls[0].id : '';
    }
    var curItem = halls.find(function (x) { return x.id === calItemId; }) || null;

    ctx.actionsSlot.innerHTML =
      '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3bOpenBlkBtn">+ حظر تاريخ/صيانة</button>' +
      '<button type="button" class="m3a-btn m3a-btn-primary" id="m3bQuickBkgBtn">+ حجز سريع</button>';

    // Build month calendar matrix (Saturday-first for Yemen/Arabic week)
    var firstOfMonth = new Date(calYear, calMonth, 1);
    var startOffset = (firstOfMonth.getDay() + 1) % 7; // Sat=0 .. Fri=6
    var daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    var prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    var todayStr = U.toLocalDtStr(new Date()).slice(0, 10);

    var cellsHtml = '';
    var totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    for (var idx = 0; idx < totalCells; idx++) {
      var dayNum, cellY = calYear, cellM = calMonth, isOut = false;
      if (idx < startOffset) {
        dayNum = prevMonthDays - startOffset + idx + 1;
        cellM = calMonth - 1;
        if (cellM < 0) { cellM = 11; cellY--; }
        isOut = true;
      } else if (idx >= startOffset + daysInMonth) {
        dayNum = idx - (startOffset + daysInMonth) + 1;
        cellM = calMonth + 1;
        if (cellM > 11) { cellM = 0; cellY++; }
        isOut = true;
      } else {
        dayNum = idx - startOffset + 1;
      }
      var dStr = ymd(cellY, cellM, dayNum);
      var shiftsHtml = '';
      if (calItemId) {
        shiftsHtml = P3.SHIFTS.map(function (sh) {
          var res = classifySlot(calItemId, dStr, sh);
          return '<div class="m3b-sh-bar ' + res.cls + '">' + U.esc(res.label) + '</div>';
        }).join('');
      }
      var cls = 'm3b-cell' + (isOut ? ' is-out' : '') + (dStr === todayStr ? ' is-today' : '') + (dStr === calSelectedDate ? ' is-selected' : '');
      cellsHtml += '<div class="' + cls + '" data-m3b-day="' + dStr + '">' +
        '<div class="m3b-day-num"><span>' + dayNum + '</span>' + (dStr === todayStr ? '<span style="font-size:10px;color:#9a5b08;">اليوم</span>' : '') + '</div>' +
        '<div class="m3b-shifts">' + shiftsHtml + '</div>' +
      '</div>';
    }

    // Build Day Shift Inspector Panel
    var dayCardsHtml = calItemId ? P3.SHIFTS.map(function (sh) {
      var res = classifySlot(calItemId, calSelectedDate, sh);
      var startDt = calSelectedDate + 'T' + sh.start;
      var pr = P3.resolveEffectivePrice(calItemId, startDt);
      var badgeCls = res.kind === 'FREE' ? 'm3a-b-ok' : res.kind === 'HOLD' ? 'm3a-b-gold' : res.kind === 'BLOCK' ? 'm3a-b-danger' : res.kind === 'PARTIAL' ? 'm3a-b-warn' : 'm3a-b-info';
      var badgeTxt = res.kind === 'FREE' ? 'متاح للحجز' : res.kind === 'HOLD' ? 'احتفاظ مؤقت' : res.kind === 'BLOCK' ? 'محظور تشغيلياً' : res.kind === 'PARTIAL' ? 'قفل هرمي (قاعة/قسم)' : 'محجوز ومؤكد';
      return '<div class="m3b-shift-card">' +
        '<div>' +
          '<div class="m3b-shift-head">' +
            '<div><strong style="font-size:14px;color:#0c2f27;">فترة ' + U.esc(sh.label) + '</strong><div style="font-size:11.5px;color:#6c7a75;">' + U.esc(sh.badge) + '</div></div>' +
            '<span class="m3a-badge ' + badgeCls + '">' + badgeTxt + '</span>' +
          '</div>' +
          '<div style="margin-top:10px;display:flex;flex-direction:column;gap:6px;">' +
            '<div style="font-size:12.5px;color:#153d34;">السعر الفعّال: <strong>' + U.esc(U.formatMoney(pr.effective, pr.currency)) + '</strong>' +
              (pr.winner ? ' <span class="m3a-badge m3a-b-gold" style="font-size:10.5px;">' + U.esc(pr.winner.name) + '</span>' : '') +
            '</div>' +
            '<div class="m3b-buf-pill">مهلة التجهيز: ' + res.ov.setupMinutes + 'د · التنظيف: ' + res.ov.cleanupMinutes + 'د</div>' +
            (res.conflict ? '<div style="font-size:12px;color:#b42318;background:#fff1f0;padding:7px 9px;border-radius:8px;"><strong>التعارض:</strong> ' + U.esc(res.conflict.title) + ' (' + U.esc(res.conflict.code) + ')</div>' : '') +
          '</div>' +
        '</div>' +
        '<div style="display:flex;gap:8px;margin-top:6px;">' +
          (res.kind === 'FREE'
            ? '<button type="button" class="m3a-btn m3a-btn-primary" style="flex:1;" data-m3b-book-sh="' + sh.id + '">+ حجز هذه الفترة</button>' +
              '<button type="button" class="m3a-btn m3a-btn-ghost" data-m3b-blk-sh="' + sh.id + '">حظر</button>'
            : '<button type="button" class="m3a-btn m3a-btn-ghost" style="flex:1;" data-m3b-open-target="' + (res.kind === 'BLOCK' ? 'calendar-blocks' : 'bookings-list') + '">عرض التفاصيل</button>') +
        '</div>' +
      '</div>';
    }).join('') : '<div class="m3a-empty">لا توجد قاعات مفعلة في الكتالوج لهذا الفرع.</div>';

    ctx.mount.innerHTML =
      '<div class="m3b-wrap">' +
        '<div class="m3a-card">' +
          '<div class="m3b-cal-head">' +
            '<div style="min-width:260px;flex:1;max-width:360px;">' +
              UI.dropdownHtml('cal_item', halls.map(function (h) {
                return { value: h.id, label: h.name, sub: (h.item_code || h.id) + ' · ' + U.getBranchName(h.unit_id) + (h.parent_id ? ' (قسم فرعي)' : ' (قاعة رئيسية)') };
              }), calItemId) +
            '</div>' +
            '<div class="m3b-cal-nav">' +
              '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3bPrevM">السابق</button>' +
              '<div class="m3b-month-lbl">' + AR_MONTHS[calMonth] + ' ' + calYear + '</div>' +
              '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3bNextM">التالي</button>' +
              '<button type="button" class="m3a-btn m3a-btn-gold" id="m3bTodayBtn">اليوم</button>' +
            '</div>' +
          '</div>' +
          '<div class="m3b-legend" style="margin:12px 0;">' +
            '<span class="m3b-leg-item"><i class="m3b-dot m3b-dot-free"></i>متاح</span>' +
            '<span class="m3b-leg-item"><i class="m3b-dot m3b-dot-conf"></i>مؤكد</span>' +
            '<span class="m3b-leg-item"><i class="m3b-dot m3b-dot-hold"></i>احتفاظ مؤقت</span>' +
            '<span class="m3b-leg-item"><i class="m3b-dot m3b-dot-part"></i>قفل هرمي (قاعة/قسم)</span>' +
            '<span class="m3b-leg-item"><i class="m3b-dot m3b-dot-blk"></i>حظر صيانة/تشغيل</span>' +
          '</div>' +
          '<div class="m3b-grid-head">' + AR_DAYS.map(function (d) { return '<div class="m3b-wday">' + d + '</div>'; }).join('') + '</div>' +
          '<div class="m3b-grid">' + cellsHtml + '</div>' +
        '</div>' +

        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-card-title">فاحص فترات اليوم المحدد: ' + U.esc(calSelectedDate) + (curItem ? ' — ' + U.esc(curItem.name) : '') + '</div>' +
            '<span class="m3a-badge m3a-b-info">فحص هرمي + مهلة التجهيز والتنظيف</span>' +
          '</div>' +
          '<div class="m3b-day-panel">' + dayCardsHtml + '</div>' +
        '</div>' +
      '</div>';

    UI.bindDropdowns(ctx.mount, {
      cal_item: function (v) { calItemId = v; renderCalendar(ctx); }
    });
    ctx.mount.querySelector('#m3bPrevM').addEventListener('click', function () {
      calMonth--; if (calMonth < 0) { calMonth = 11; calYear--; } renderCalendar(ctx);
    });
    ctx.mount.querySelector('#m3bNextM').addEventListener('click', function () {
      calMonth++; if (calMonth > 11) { calMonth = 0; calYear++; } renderCalendar(ctx);
    });
    ctx.mount.querySelector('#m3bTodayBtn').addEventListener('click', function () {
      var t = new Date(); calYear = t.getFullYear(); calMonth = t.getMonth(); calSelectedDate = U.toLocalDtStr(t).slice(0, 10); renderCalendar(ctx);
    });
    ctx.mount.querySelectorAll('[data-m3b-day]').forEach(function (c) {
      c.addEventListener('click', function () { calSelectedDate = c.getAttribute('data-m3b-day'); renderCalendar(ctx); });
    });
    ctx.mount.querySelectorAll('[data-m3b-book-sh]').forEach(function (b) {
      b.addEventListener('click', function () {
        P3.openQuickBookingModal({ unit_id: curItem ? curItem.unit_id : br, item_id: calItemId, date: calSelectedDate, shift_id: b.getAttribute('data-m3b-book-sh') });
      });
    });
    ctx.mount.querySelectorAll('[data-m3b-blk-sh]').forEach(function (b) {
      b.addEventListener('click', function () {
        var sh = P3.getShiftMeta(b.getAttribute('data-m3b-blk-sh'));
        openBlockModal({ unit_id: curItem ? curItem.unit_id : br, item_id: calItemId, start_at: calSelectedDate + 'T' + sh.start, end_at: calSelectedDate + 'T' + sh.end });
      });
    });
    ctx.mount.querySelectorAll('[data-m3b-open-target]').forEach(function (b) {
      b.addEventListener('click', function () { API.setState({ workspaceId: 'daily-bookings', pageId: b.getAttribute('data-m3b-open-target') }); });
    });
    ctx.actionsSlot.querySelector('#m3bQuickBkgBtn').addEventListener('click', function () {
      P3.openQuickBookingModal({ unit_id: curItem ? curItem.unit_id : br, item_id: calItemId, date: calSelectedDate });
    });
    ctx.actionsSlot.querySelector('#m3bOpenBlkBtn').addEventListener('click', function () {
      openBlockModal({ unit_id: curItem ? curItem.unit_id : br, item_id: calItemId });
    });
  }

  /* --------------------------------------------------------------------------
   * SCREEN #09: CALENDAR BLOCKS & MAINTENANCE (calendar-blocks)
   * -------------------------------------------------------------------------- */
  var blkFilter = 'ALL';

  function openBlockModal(prefill) {
    var pf = prefill || {};
    var branches = U.getBranches();
    var initBranch = pf.unit_id && pf.unit_id !== 'ALL' ? pf.unit_id : branches[0].id;
    var items = U.getCatalogItems({ activeOnly: true }).filter(function (x) {
      return x.item_kind === 'HALL' || x.item_kind === 'HALL_SECTION' || x.item_kind === 'EXCLUSIVE_ASSET';
    });
    var selScope = pf.scope || 'RESOURCE';
    var selBranch = initBranch;
    var selItem = pf.item_id || (items[0] ? items[0].id : '');
    var selType = pf.block_type || 'MAINTENANCE';

    UI.modal({
      title: 'إضافة حظر تواريخ / صيانة تشغيلية',
      subtitle: 'يتحقق النظام من عدم وجود حجوزات مؤكدة متعارضة قبل اعتماد الحظر (Build 46)',
      bodyHtml:
        '<div class="m3a-fgrid">' +
          '<div class="m3a-field"><label>نطاق الحظر</label>' +
            UI.dropdownHtml('blk_scope', [
              { value: 'RESOURCE', label: 'مورد محدد (قاعة / قسم / أصل حصري)' },
              { value: 'BRANCH', label: 'الفرع بالكامل (إغلاق فرع)' }
            ], selScope) +
          '</div>' +
          '<div class="m3a-field"><label>نوع الحظر</label>' +
            UI.dropdownHtml('blk_type', [
              { value: 'MAINTENANCE', label: 'صيانة دورية / طارئة (MAINTENANCE)' },
              { value: 'HOLIDAY', label: 'إجازة رسمية / جرد (HOLIDAY)' },
              { value: 'PRIVATE_OWNER_USE', label: 'استخدام خاص للمالك (PRIVATE_OWNER_USE)' },
              { value: 'EMERGENCY', label: 'طوارئ تشغيلية (EMERGENCY)' }
            ], selType) +
          '</div>' +
          '<div class="m3a-field"><label>الفرع</label>' +
            UI.dropdownHtml('blk_branch', branches.map(function (b) { return { value: b.id, label: b.name }; }), selBranch) +
          '</div>' +
          '<div class="m3a-field" id="m3bItemField"><label>المورد المستهدف</label>' +
            UI.dropdownHtml('blk_item', items.map(function (it) { return { value: it.id, label: it.name, sub: U.getBranchName(it.unit_id) }; }), selItem) +
          '</div>' +
          '<div class="m3a-field"><label>بداية الحظر</label><input type="datetime-local" class="m3a-input" id="m3bStart" value="' + U.esc(pf.start_at || U.addDaysIso(2, 8, 0)) + '"></div>' +
          '<div class="m3a-field"><label>نهاية الحظر</label><input type="datetime-local" class="m3a-input" id="m3bEnd" value="' + U.esc(pf.end_at || U.addDaysIso(2, 13, 0)) + '"></div>' +
          '<div class="m3a-field is-full"><label>سبب الحظر (إلزامي)</label><textarea class="m3a-textarea" id="m3bReason" placeholder="مثال: صيانة التكييف المركزي أو تجهيزات إضاءة..."></textarea></div>' +
        '</div>',
      onMount: function (el) {
        var itemField = el.querySelector('#m3bItemField');
        function toggleScope() { itemField.style.display = selScope === 'BRANCH' ? 'none' : 'flex'; }
        toggleScope();
        UI.bindDropdowns(el, {
          blk_scope: function (v) { selScope = v; toggleScope(); },
          blk_type: function (v) { selType = v; },
          blk_branch: function (v) { selBranch = v; },
          blk_item: function (v) { selItem = v; }
        });
      },
      actions: [
        { label: 'إلغاء', variant: 'ghost', onClick: function (c) { c.close(); } },
        {
          label: 'اعتماد الحظر',
          variant: 'primary',
          onClick: function (c) {
            var startAt = c.el.querySelector('#m3bStart').value;
            var endAt = c.el.querySelector('#m3bEnd').value;
            var reason = (c.el.querySelector('#m3bReason').value || '').trim();
            if (selScope === 'RESOURCE' && !selItem) return c.setError('اختر مورداً لحظر الفترة (422).');
            if (!startAt || !endAt || endAt <= startAt) return c.setError('نهاية الحظر يجب أن تكون بعد بدايته.');
            if (!reason) return c.setError('أدخل سبب الحظر لتوثيقه في التقويم وسجل التدقيق.');

            // Build 46 conflict-on-create guard
            if (selScope === 'RESOURCE') {
              var ov = P3.checkOverlap({ itemId: selItem, startDt: startAt, endDt: endAt, includeBuffers: false });
              if (!ov.ok) return c.setError('تعارض 409: لا يمكن حظر فترة تحتوي إشغالاً قائماً (' + ov.conflicts[0].code + ' — ' + ov.conflicts[0].title + ').');
            }

            var itemObj = items.find(function (x) { return x.id === selItem; });
            var list = (API.db.get('calendar_blocks') || []).slice();
            var rec = {
              id: U.uid('BLK'),
              unit_id: selBranch,
              scope: selScope,
              item_id: selScope === 'BRANCH' ? '' : selItem,
              item_name: selScope === 'BRANCH' ? ('كامل ' + U.getBranchName(selBranch)) : (itemObj ? itemObj.name : selItem),
              block_type: selType,
              start_at: startAt,
              end_at: endAt,
              reason: reason,
              state: 'ACTIVE',
              created_by: API.getState().roleId || 'OWNER',
              row_version: 1,
              created_at: U.nowIso()
            };
            list.unshift(rec);
            API.db.set('calendar_blocks', list);
            P3.logAudit('CALENDAR_BLOCK_CREATED', rec.id, 'إنشاء حظر تقويم: ' + rec.item_name + ' (' + rec.block_type + ')');
            API.toast('تم اعتماد حظر التقويم ' + rec.id + ' بنجاح.');
            return true;
          }
        }
      ]
    });
  }

  function renderCalendarBlocks(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    ctx.actionsSlot.innerHTML = '<button type="button" class="m3a-btn m3a-btn-primary" id="m3bAddBlkBtn">+ إضافة حظر / صيانة</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var all = (API.db.get('calendar_blocks') || []).filter(function (b) { return br === 'ALL' || b.unit_id === br; });
    var activeCnt = all.filter(function (x) { return x.state === 'ACTIVE'; }).length;
    var relCnt = all.filter(function (x) { return x.state === 'RELEASED'; }).length;
    var rows = all.filter(function (x) { return blkFilter === 'ALL' || x.state === blkFilter; });

    var typeMap = { MAINTENANCE: 'صيانة', HOLIDAY: 'إجازة / جرد', PRIVATE_OWNER_USE: 'استخدام خاص', EMERGENCY: 'طوارئ' };

    ctx.mount.innerHTML =
      '<div class="m3b-wrap">' +
        '<div class="m3a-kpi-grid">' +
          '<div class="m3a-kpi" style="--m3a-accent:#c93b2b"><div class="m3a-kpi-label">حالات الحظر السارية</div><div class="m3a-kpi-val">' + activeCnt + '</div><div class="m3a-kpi-sub">تمنع الحجز فوراً في التقويم</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#0e6245"><div class="m3a-kpi-label">فترات تم إطلاقها</div><div class="m3a-kpi-val">' + relCnt + '</div><div class="m3a-kpi-sub">محفوظة كسجل تاريخي (Release Guard)</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#b9935b"><div class="m3a-kpi-label">حظر الصيانة</div><div class="m3a-kpi-val">' + all.filter(function (x) { return x.block_type === 'MAINTENANCE'; }).length + '</div><div class="m3a-kpi-sub">تكييف، إضاءة، تجهيزات</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#184e8b"><div class="m3a-kpi-label">إجمالي السجلات</div><div class="m3a-kpi-val">' + all.length + '</div><div class="m3a-kpi-sub">نطاق ' + U.esc(U.getBranchName(br)) + '</div></div>' +
        '</div>' +

        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل', all.length], ['ACTIVE', 'ساري الآن', activeCnt], ['RELEASED', 'تم إطلاقه', relCnt]].map(function (p) {
                return '<button type="button" class="m3a-chip' + (blkFilter === p[0] ? ' is-active' : '') + '" data-bf="' + p[0] + '">' + p[1] + '<span class="m3a-chip-cnt">' + p[2] + '</span></button>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<table class="m3a-table">' +
            '<thead><tr><th style="width:14%">الرمز والنوع</th><th style="width:24%">المورد / الفرع</th><th style="width:22%">الفترة الزمنية</th><th style="width:20%">السبب</th><th style="width:12%">الحالة</th><th style="width:8%">إجراء</th></tr></thead>' +
            '<tbody>' +
            (rows.length ? rows.map(function (b) {
              return '<tr>' +
                '<td><strong>' + U.esc(b.id) + '</strong><div><span class="m3a-badge m3a-b-muted" style="margin-top:3px;">' + U.esc(typeMap[b.block_type] || b.block_type) + '</span></div></td>' +
                '<td><strong>' + U.esc(b.item_name) + '</strong><div style="font-size:11px;color:#6c7a75;">' + U.esc(U.getBranchName(b.unit_id)) + '</div></td>' +
                '<td style="font-variant-numeric:tabular-nums;font-size:12px;">' + U.esc((b.start_at || '').replace('T', ' ')) + '<div style="color:#6c7a75;">إلى ' + U.esc((b.end_at || '').replace('T', ' ')) + '</div></td>' +
                '<td>' + U.esc(b.reason) + (b.release_reason ? '<div style="font-size:11px;color:#0e6245;margin-top:3px;">سبب الإطلاق: ' + U.esc(b.release_reason) + '</div>' : '') + '</td>' +
                '<td><span class="m3a-badge ' + (b.state === 'ACTIVE' ? 'm3a-b-danger' : 'm3a-b-ok') + '">' + (b.state === 'ACTIVE' ? 'ساري' : 'مُطلق') + '</span></td>' +
                '<td><button type="button" class="m3a-kebab-btn" data-blk-kebab="' + U.esc(b.id) + '">⋮</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="m3a-empty">لا توجد سجلات حظر مطابقة.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    ctx.actionsSlot.querySelector('#m3bAddBlkBtn').addEventListener('click', function () { openBlockModal({ unit_id: br }); });
    ctx.mount.querySelectorAll('[data-bf]').forEach(function (btn) {
      btn.addEventListener('click', function () { blkFilter = btn.getAttribute('data-bf'); renderCalendarBlocks(ctx); });
    });
    ctx.mount.querySelectorAll('[data-blk-kebab]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var id = btn.getAttribute('data-blk-kebab');
        var rec = (API.db.get('calendar_blocks') || []).find(function (x) { return x.id === id; });
        if (!rec) return;
        UI.kebab(btn, [
          {
            label: 'فك الحظر وإطلاق الفترة (Release Guard)',
            disabled: rec.state !== 'ACTIVE',
            onClick: function () {
              UI.modal({
                title: 'فك الحظر التشغيلي — ' + rec.id,
                subtitle: rec.item_name + ' (v' + (rec.row_version || 1) + ')',
                bodyHtml: '<div class="m3a-field"><label>سبب فك الحظر (إلزامي لحفظ سجل التدقيق)</label><textarea class="m3a-textarea" id="m3bRelReason" placeholder="مثال: اكتملت أعمال الصيانة قبل الموعد..."></textarea></div>',
                actions: [
                  { label: 'إلغاء', variant: 'ghost', onClick: function (c) { c.close(); } },
                  {
                    label: 'تأكيد فك الحظر',
                    variant: 'primary',
                    onClick: function (c) {
                      var rr = (c.el.querySelector('#m3bRelReason').value || '').trim();
                      if (!rr) return c.setError('يجب كتابة سبب فك الحظر.');
                      var list = (API.db.get('calendar_blocks') || []).slice();
                      var idx = list.findIndex(function (x) { return x.id === rec.id; });
                      if (idx === -1 || list[idx].state !== 'ACTIVE') return c.setError('اختر حظراً تشغيلياً سارياً (409).');
                      list[idx] = Object.assign({}, list[idx], {
                        state: 'RELEASED',
                        release_reason: rr,
                        released_at: U.nowIso(),
                        row_version: Number(list[idx].row_version || 1) + 1
                      });
                      API.db.set('calendar_blocks', list);
                      P3.logAudit('CALENDAR_BLOCK_RELEASED', rec.id, 'إطلاق حظر التقويم: ' + rr);
                      API.toast('تم إطلاق الفترة ' + rec.id + ' وعادت متاحة في التقويم.');
                      return true;
                    }
                  }
                ]
              });
            }
          },
          {
            label: 'عرض في التقويم',
            onClick: function () {
              if (rec.item_id) calItemId = rec.item_id;
              if (rec.start_at) calSelectedDate = rec.start_at.slice(0, 10);
              API.setState({ workspaceId: 'daily-bookings', pageId: 'calendar' });
            }
          }
        ]);
      });
    });
  }

  API.registerScreen('calendar', renderCalendar);
  API.registerScreen('calendar-blocks', renderCalendarBlocks);
})(window);
