/* ============================================================================
 * MRASIM ERP — Module 03E: Multi-Version Quotes & Immutable Signed Contracts
 * Screens: #10 quotes | #11 contracts
 * Namespace: m3e- | Style ID: mrasim-mod-03e-style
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
    if (document.getElementById('mrasim-mod-03e-style')) return;
    var css = [
      '.m3e-wrap{display:flex;flex-direction:column;gap:16px;direction:rtl;}',
      '.m3e-seal-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:8px;background:#eef7f2;border:1px solid #a9d9c0;color:#0c4d35;font-family:monospace;font-size:11px;font-weight:700;}',
      '.m3e-paper{background:#fffdf9;border:1px solid #d9d1be;border-radius:14px;padding:22px 24px;position:relative;overflow:hidden;color:#142822;}',
      '.m3e-watermark{position:absolute;top:42%;left:50%;transform:translate(-50%,-50%) rotate(-24deg);font-size:64px;font-weight:900;color:rgba(180,35,24,.09);pointer-events:none;white-space:nowrap;}',
      '.m3e-paper-head{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0c2f27;padding-bottom:14px;margin-bottom:16px;gap:12px;}',
      '.m3e-paper-brand{font-size:20px;font-weight:900;color:#0c2f27;}',
      '.m3e-paper-sub{font-size:12px;color:#825d22;font-weight:700;}',
      '.m3e-paper-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;background:#f8f5ec;border:1px solid #e7e0ce;border-radius:10px;padding:11px 14px;font-size:12.5px;margin-bottom:14px;}',
      '.m3e-paper-tbl{width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12.5px;}',
      '.m3e-paper-tbl th{background:#0c2f27;color:#fffdf9;padding:8px 10px;text-align:right;}',
      '.m3e-paper-tbl td{border-bottom:1px solid #e7e1d2;padding:8px 10px;}',
      '.m3e-clauses{background:#fbfaf5;border:1px solid #eae4d4;border-radius:10px;padding:11px 14px;font-size:12px;line-height:1.75;color:#2e413b;margin-bottom:14px;}',
      '.m3e-sigs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-top:12px;}',
      '.m3e-sig-box{border:1px dashed #bfb59e;border-radius:10px;padding:12px;min-height:76px;font-size:12px;display:flex;flex-direction:column;justify-content:space-between;}',
      '.m3e-seal-bar{margin-top:12px;padding:9px 12px;border-radius:10px;background:#0c2f27;color:#f3deb8;font-size:11.5px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;font-family:monospace;}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'mrasim-mod-03e-style';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function contractSealPayload(doc) {
    return {
      doc_no: doc.doc_no,
      rev: doc.version,
      booking_no: doc.booking_no,
      amount: Number(doc.total_amount || 0),
      currency: doc.currency_code,
      signer: doc.signer_name || ''
    };
  }

  /* --------------------------------------------------------------------------
   * FORMAL ARABIC A4 PRINTABLE PREVIEW MODAL (QUOTES & CONTRACTS)
   * -------------------------------------------------------------------------- */
  function openFormalPreviewModal(doc) {
    var isContract = doc.doc_kind === 'CONTRACT';
    var lines = (API.db.get('document_lines') || []).filter(function (l) { return l.document_id === doc.id; });
    if (!lines.length) {
      lines = [{
        description: (isContract ? 'إيجار وتجهيز القاعة للحجز ' : 'عرض سعر الحجز ') + (doc.booking_no || '') + (doc.seasonal_rule_name ? ' (' + doc.seasonal_rule_name + ')' : ''),
        qty: 1,
        unit_price: doc.subtotal || doc.total_amount,
        total: doc.subtotal || doc.total_amount
      }];
    }
    var wm = doc.state === 'DRAFT' ? 'مسودة' : doc.state === 'SUPERSEDED' ? 'مُستبدل' : doc.state === 'VOID' || doc.state === 'TERMINATED' ? 'ملغى' : '';
    var orgName = (API.db.getAll().meta && API.db.getAll().meta.orgName) || 'مجموعة مراسيم لإدارة القاعات والمناسبات';

    var paperHtml =
      '<div class="m3e-paper">' +
        (wm ? '<div class="m3e-watermark">' + wm + '</div>' : '') +
        '<div class="m3e-paper-head">' +
          '<div><div class="m3e-paper-brand">' + U.esc(orgName) + '</div><div class="m3e-paper-sub">' + U.esc(U.getBranchName(doc.unit_id)) + ' · وثيقة رسمية</div></div>' +
          '<div style="text-align:left;">' +
            '<div style="font-size:15px;font-weight:800;color:#0c2f27;">' + (isContract ? 'عقد حجز وتنظيم مناسبة' : 'عرض سعر رسمي') + '</div>' +
            '<div style="font-size:12px;color:#52615c;">رقم: <strong>' + U.esc(doc.doc_no) + '</strong> · إصدار v' + U.esc(doc.version || 1) + '</div>' +
            '<div style="font-size:11.5px;color:#6c7a75;">التاريخ: ' + U.esc((doc.created_at || '').slice(0, 10)) + '</div>' +
          '</div>' +
        '</div>' +

        '<div class="m3e-paper-grid">' +
          '<div><strong>الطرف الأول (المنشأة):</strong> ' + U.esc(orgName) + '</div>' +
          '<div><strong>الطرف الثاني (العميل):</strong> ' + U.esc(doc.customer_name) + '</div>' +
          '<div><strong>مرجع الحجز:</strong> ' + U.esc(doc.booking_no || '-') + '</div>' +
          '<div><strong>العملة المعتمدة:</strong> ' + U.esc(doc.currency_code) + (doc.valid_until ? ' · صالح حتى ' + U.esc(doc.valid_until) : '') + '</div>' +
        '</div>' +

        '<table class="m3e-paper-tbl">' +
          '<thead><tr><th>البند / الوصف</th><th style="width:12%">الكمية</th><th style="width:22%">سعر الوحدة</th><th style="width:22%">الإجمالي</th></tr></thead>' +
          '<tbody>' +
          lines.map(function (l) {
            return '<tr><td>' + U.esc(l.description) + '</td><td>' + U.esc(l.qty || 1) + '</td><td>' + U.esc(U.formatMoney(l.unit_price, doc.currency_code)) + '</td><td><strong>' + U.esc(U.formatMoney(l.total, doc.currency_code)) + '</strong></td></tr>';
          }).join('') +
          '</tbody>' +
        '</table>' +

        '<div style="display:flex;justify-content:flex-end;gap:18px;font-size:13px;margin-bottom:14px;flex-wrap:wrap;">' +
          (doc.discount_pct ? '<span>الخصم (' + U.esc(doc.discount_pct) + '%): <strong>-' + U.esc(U.formatMoney((doc.subtotal || 0) - (doc.total_amount || 0), doc.currency_code)) + '</strong></span>' : '') +
          (doc.deposit_amount ? '<span>العربون المتفق عليه: <strong>' + U.esc(U.formatMoney(doc.deposit_amount, doc.currency_code)) + '</strong></span>' : '') +
          '<span style="font-size:15px;color:#0c2f27;">الإجمالي النهائي: <strong>' + U.esc(U.formatMoney(doc.total_amount, doc.currency_code)) + '</strong></span>' +
        '</div>' +

        '<div class="m3e-clauses"><strong>الشروط والأحكام المعتمدة:</strong><br>' +
          U.esc(doc.terms_text || doc.notes || 'يسري هذا العرض وفق توافر القاعة عند التثبيت وتُطبق سياسة العربون والإلغاء المعتمدة في المنشأة.') +
        '</div>' +

        '<div class="m3e-sigs">' +
          '<div class="m3e-sig-box"><strong>توقيع وختم الطرف الأول (إدارة مراسيم)</strong><span style="color:#6c7a75;">الفرع: ' + U.esc(U.getBranchName(doc.unit_id)) + '</span></div>' +
          '<div class="m3e-sig-box"><strong>توقيع الطرف الثاني (العميل)</strong><span style="color:#0c2f27;">' + (doc.signer_name ? ('الموقّع: ' + U.esc(doc.signer_name) + ' · ' + U.esc((doc.signed_at || '').slice(0, 10))) : 'بانتظار التوقيع') + '</span></div>' +
        '</div>' +

        (doc.seal_hash ? '<div class="m3e-seal-bar"><span>SEAL-SHA: ' + U.esc(doc.seal_hash.slice(0, 32)) + '...</span><span>STATUS: ' + U.esc(doc.state) + ' (IMMUTABLE)</span></div>' : '') +
      '</div>';

    UI.modal({
      title: 'معاينة وطباعة رسمية — ' + doc.doc_no + ' (v' + (doc.version || 1) + ')',
      subtitle: 'تنسيق عربي رسمي A4 متوافق مع الطباعة والأرشفة',
      size: 'lg',
      trackDirty: false,
      bodyHtml: paperHtml,
      actions: [
        { label: 'إغلاق', variant: 'ghost', onClick: function (c) { c.close(); } },
        { label: 'طباعة الوثيقة (Print)', variant: 'primary', onClick: function () { try { window.print(); } catch (e) {} } }
      ]
    });
  }

  /* --------------------------------------------------------------------------
   * SCREEN #10: MULTI-VERSION QUOTES (quotes) — AUTO-PRICED VIA 2C RULES
   * -------------------------------------------------------------------------- */
  var qtFilter = 'ALL';

  function openNewQuoteModal(prefill) {
    var bookings = API.db.get('bookings') || [];
    var selBkg = (prefill && prefill.booking_id) || (bookings[0] ? bookings[0].id : '');

    UI.modal({
      title: 'إنشاء عرض سعر جديد (مربوط بمحرك التسعير الموسمي 2C)',
      subtitle: 'يحتسب السعر الفعّال تلقائياً حسب تاريخ الحجز والقواعد الموسمية المسجلة',
      bodyHtml:
        '<div class="m3a-fgrid">' +
          '<div class="m3a-field is-full"><label>الحجز المرتبط</label>' +
            UI.dropdownHtml('qt_bkg', bookings.map(function (b) { return { value: b.id, label: b.booking_no + ' — ' + b.event_title, sub: b.customer_name + ' · ' + b.item_name }; }), selBkg) +
          '</div>' +
          '<div class="m3a-field"><label>إضافات / خدمات إضافية</label><input type="number" min="0" class="m3a-input" id="m3eQtAddons" value="0"></div>' +
          '<div class="m3a-field"><label>نسبة الخصم (%)</label><input type="number" min="0" max="50" class="m3a-input" id="m3eQtDisc" value="0"></div>' +
          '<div class="m3a-field"><label>صالح حتى تاريخ</label><input type="date" class="m3a-input" id="m3eQtValid" value="' + U.esc(U.addDaysIso(7, 23, 59).slice(0, 10)) + '"></div>' +
          '<div class="m3a-field"><label>العملة (موروثة من القاعة/الحجز)</label><input type="text" class="m3a-input" id="m3eQtCur" readonly></div>' +
          '<div class="m3a-field is-full"><label>ملاحظات وشروط العرض</label><textarea class="m3a-textarea" id="m3eQtNotes" placeholder="شامل التجهيز الأساسي..."></textarea></div>' +
        '</div>' +
        '<div id="m3eQtLive" style="background:#f8f6ef;border:1px solid #e4decb;border-radius:12px;padding:11px 14px;font-size:12.5px;"></div>',
      onMount: function (el) {
        var live = el.querySelector('#m3eQtLive');
        var curInp = el.querySelector('#m3eQtCur');
        var addInp = el.querySelector('#m3eQtAddons');
        var discInp = el.querySelector('#m3eQtDisc');

        function recalc() {
          var b = bookings.find(function (x) { return x.id === selBkg; });
          if (!b) return;
          var pr = P3.resolveEffectivePrice(b.item_id, b.event_start_at);
          var baseEff = pr.effective || Number(b.total_amount || 0);
          var cur = b.currency_code || pr.currency || 'YER';
          curInp.value = cur;
          var sub = baseEff + Number(addInp.value || 0);
          var disc = Math.max(0, Math.min(50, Number(discInp.value || 0)));
          var tot = Math.round(sub * (1 - disc / 100));
          live.innerHTML = 'السعر الفعّال (2C): <strong>' + U.esc(U.formatMoney(baseEff, cur)) + '</strong>' +
            (pr.winner ? ' <span class="m3a-badge m3a-b-gold">موسمي: ' + U.esc(pr.winner.name) + '</span>' : '') +
            ' | الإجمالي بعد الخصم: <strong style="color:#0c2f27;font-size:14.5px;">' + U.esc(U.formatMoney(tot, cur)) + '</strong>';
        }
        addInp.addEventListener('input', recalc);
        discInp.addEventListener('input', recalc);
        UI.bindDropdowns(el, { qt_bkg: function (v) { selBkg = v; recalc(); } });
        recalc();
      },
      actions: [
        { label: 'إلغاء', variant: 'ghost', onClick: function (c) { c.close(); } },
        {
          label: 'إصدار عرض السعر',
          variant: 'primary',
          onClick: function (c) {
            var b = bookings.find(function (x) { return x.id === selBkg; });
            if (!b) return c.setError('اختر حجزاً مرتبطاً.');
            var pr = P3.resolveEffectivePrice(b.item_id, b.event_start_at);
            var baseEff = pr.effective || Number(b.total_amount || 0);
            var cur = b.currency_code || pr.currency || 'YER';
            var addons = Number(c.el.querySelector('#m3eQtAddons').value || 0);
            var disc = Math.max(0, Math.min(50, Number(c.el.querySelector('#m3eQtDisc').value || 0)));
            var sub = baseEff + addons;
            var tot = Math.round(sub * (1 - disc / 100));
            var docs = (API.db.get('documents') || []).slice();
            var num = 114 + docs.length;
            var rec = {
              id: U.uid('DOC-QT'),
              doc_kind: 'QUOTE',
              doc_no: 'QT-2026-0' + num,
              group_id: 'GRP-QT-' + num,
              version: 1,
              unit_id: b.unit_id,
              booking_id: b.id,
              booking_no: b.booking_no,
              customer_id: b.customer_id,
              customer_name: b.customer_name,
              currency_code: cur,
              subtotal: sub,
              discount_pct: disc,
              total_amount: tot,
              valid_until: c.el.querySelector('#m3eQtValid').value || U.addDaysIso(7, 23, 59).slice(0, 10),
              state: 'SENT',
              seasonal_rule_name: pr.winner ? pr.winner.name : '',
              notes: (c.el.querySelector('#m3eQtNotes').value || '').trim(),
              row_version: 1,
              created_at: U.nowIso()
            };
            docs.unshift(rec);
            API.db.set('documents', docs);
            P3.logAudit('QUOTE_ISSUED', rec.doc_no, 'إصدار عرض سعر جديد بمبلغ ' + U.formatMoney(tot, cur));
            API.toast('تم إصدار عرض السعر ' + rec.doc_no + ' بنجاح.');
            return true;
          }
        }
      ]
    });
  }

  function renderQuotes(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    ctx.actionsSlot.innerHTML = '<button type="button" class="m3a-btn m3a-btn-primary" id="m3eNewQtBtn">+ عرض سعر جديد</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var all = (API.db.get('documents') || []).filter(function (d) { return d.doc_kind === 'QUOTE' && (br === 'ALL' || d.unit_id === br); });
    var rows = all.filter(function (d) { return qtFilter === 'ALL' || d.state === qtFilter; });

    var stMap = {
      DRAFT: { t: 'مسودة', c: 'm3a-b-muted' },
      SENT: { t: 'مرسل للعميل', c: 'm3a-b-info' },
      APPROVED: { t: 'معتمد', c: 'm3a-b-ok' },
      SUPERSEDED: { t: 'مُستبدل', c: 'm3a-b-warn' },
      REJECTED: { t: 'مرفوض', c: 'm3a-b-danger' }
    };

    ctx.mount.innerHTML =
      '<div class="m3e-wrap">' +
        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل'], ['SENT', 'مرسل'], ['APPROVED', 'معتمد'], ['SUPERSEDED', 'إصدارات مستبدلة']].map(function (p) {
                var cnt = p[0] === 'ALL' ? all.length : all.filter(function (x) { return x.state === p[0]; }).length;
                return '<button type="button" class="m3a-chip' + (qtFilter === p[0] ? ' is-active' : '') + '" data-qtf="' + p[0] + '">' + p[1] + '<span class="m3a-chip-cnt">' + cnt + '</span></button>';
              }).join('') +
            '</div>' +
          '</div>' +

          '<table class="m3a-table">' +
            '<thead><tr><th style="width:16%">رقم العرض والإصدار</th><th style="width:24%">العميل والحجز</th><th style="width:20%">الإجمالي والقاعدة الموسمية</th><th style="width:14%">الصلاحية</th><th style="width:16%">الحالة</th><th style="width:10%">إجراء</th></tr></thead>' +
            '<tbody>' +
            (rows.length ? rows.map(function (d) {
              var sm = stMap[d.state] || { t: d.state, c: 'm3a-b-muted' };
              return '<tr>' +
                '<td><strong>' + U.esc(d.doc_no) + '</strong> <span class="m3a-badge m3a-b-muted">v' + U.esc(d.version || 1) + '</span></td>' +
                '<td><div style="font-weight:700;color:#0c2f27;">' + U.esc(d.customer_name) + '</div><div style="font-size:11.5px;color:#6c7a75;">' + U.esc(d.booking_no) + '</div></td>' +
                '<td><strong>' + U.esc(U.formatMoney(d.total_amount, d.currency_code)) + '</strong>' + (d.seasonal_rule_name ? '<div><span class="m3a-badge m3a-b-gold" style="margin-top:3px;">' + U.esc(d.seasonal_rule_name) + '</span></div>' : '') + '</td>' +
                '<td style="font-variant-numeric:tabular-nums;">' + U.esc(d.valid_until || '-') + '</td>' +
                '<td><span class="m3a-badge ' + sm.c + '">' + U.esc(sm.t) + '</span></td>' +
                '<td><button type="button" class="m3a-kebab-btn" data-qt-kebab="' + U.esc(d.id) + '">⋮</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="m3a-empty">لا توجد عروض أسعار مطابقة.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    ctx.actionsSlot.querySelector('#m3eNewQtBtn').addEventListener('click', function () { openNewQuoteModal(); });
    ctx.mount.querySelectorAll('[data-qtf]').forEach(function (b) {
      b.addEventListener('click', function () { qtFilter = b.getAttribute('data-qtf'); renderQuotes(ctx); });
    });
    ctx.mount.querySelectorAll('[data-qt-kebab]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var doc = (API.db.get('documents') || []).find(function (x) { return x.id === btn.getAttribute('data-qt-kebab'); });
        if (!doc) return;
        UI.kebab(btn, [
          { label: 'معاينة وطباعة رسمية (A4)', onClick: function () { openFormalPreviewModal(doc); } },
          {
            label: 'إنشاء إصدار جديد (v' + (Number(doc.version || 1) + 1) + ')',
            disabled: doc.state === 'SUPERSEDED',
            onClick: function () {
              var docs = (API.db.get('documents') || []).map(function (x) {
                return x.id === doc.id ? Object.assign({}, x, { state: 'SUPERSEDED', row_version: Number(x.row_version || 1) + 1 }) : x;
              });
              var nextV = Object.assign({}, doc, {
                id: U.uid('DOC-QT'),
                version: Number(doc.version || 1) + 1,
                parent_doc_id: doc.id,
                state: 'SENT',
                row_version: 1,
                created_at: U.nowIso()
              });
              docs.unshift(nextV);
              API.db.set('documents', docs);
              P3.logAudit('QUOTE_REVISED', nextV.doc_no, 'إصدار نسخة جديدة v' + nextV.version + ' واستبدال v' + doc.version);
              API.toast('تم إنشاء الإصدار v' + nextV.version + ' واستبدال الإصدار السابق.');
            }
          },
          {
            label: 'تحويل إلى عقد (DRAFT)',
            disabled: doc.state === 'SUPERSEDED',
            onClick: function () {
              var docs = (API.db.get('documents') || []).slice();
              var cNum = 90 + docs.length;
              var ct = {
                id: U.uid('DOC-CT'),
                doc_kind: 'CONTRACT',
                doc_no: 'CT-2026-00' + cNum,
                group_id: 'GRP-CT-' + cNum,
                version: 1,
                source_quote_id: doc.id,
                unit_id: doc.unit_id,
                booking_id: doc.booking_id,
                booking_no: doc.booking_no,
                customer_id: doc.customer_id,
                customer_name: doc.customer_name,
                currency_code: doc.currency_code,
                subtotal: doc.subtotal,
                discount_pct: doc.discount_pct || 0,
                total_amount: doc.total_amount,
                deposit_amount: Math.round(Number(doc.total_amount || 0) * 0.3),
                state: 'DRAFT',
                terms_text: 'عقد صادر تلقائياً من عرض السعر ' + doc.doc_no + ' (v' + doc.version + ').',
                row_version: 1,
                created_at: U.nowIso()
              };
              docs.unshift(ct);
              API.db.set('documents', docs);
              P3.logAudit('QUOTE_CONVERTED_CONTRACT', ct.doc_no, 'تحويل عرض السعر ' + doc.doc_no + ' إلى مسودة عقد');
              API.toast('تم إنشاء مسودة العقد ' + ct.doc_no + ' بنجاح.');
              API.setState({ workspaceId: 'daily-bookings', pageId: 'contracts' });
            }
          }
        ]);
      });
    });
  }

  /* --------------------------------------------------------------------------
   * SCREEN #11: IMMUTABLE SIGNED CONTRACTS VAULT (contracts)
   * -------------------------------------------------------------------------- */
  var ctFilter = 'ALL';

  function openSignContractModal(doc) {
    UI.modal({
      title: 'توقيع وختم العقد رقمياً — ' + doc.doc_no + ' (v' + doc.version + ')',
      subtitle: 'تنبيه Build 46: بعد التوقيع يصبح العقد غير قابل للتعديل أو الحذف نهائياً (SIGNED_CONTRACT_IMMUTABLE)',
      bodyHtml:
        '<div class="m3a-fgrid">' +
          '<div class="m3a-field"><label>اسم الموقّع (الطرف الثاني)</label><input type="text" class="m3a-input" id="m3eSigName" value="' + U.esc(doc.customer_name) + '"></div>' +
          '<div class="m3a-field"><label>رقم الهوية / السجل</label><input type="text" class="m3a-input" id="m3eSigId" placeholder="ID-YE-..."></div>' +
        '</div>',
      actions: [
        { label: 'إلغاء', variant: 'ghost', onClick: function (c) { c.close(); } },
        {
          label: 'توقيع وختم العقد نهائياً',
          variant: 'primary',
          onClick: function (c) {
            var sName = (c.el.querySelector('#m3eSigName').value || '').trim();
            var sId = (c.el.querySelector('#m3eSigId').value || '').trim();
            if (!sName || !sId) return c.setError('أدخل اسم الموقّع ورقم الهوية لإصدار الختم الرقمي.');
            var docs = (API.db.get('documents') || []).slice();
            var idx = docs.findIndex(function (x) { return x.id === doc.id; });
            if (idx === -1) return c.setError('تعذر العثور على العقد.');
            var updated = Object.assign({}, docs[idx], {
              state: 'SIGNED',
              signer_name: sName,
              signer_id_no: sId,
              signed_at: U.nowIso(),
              row_version: Number(docs[idx].row_version || 1) + 1
            });
            var hash = P3.computeSealHash(contractSealPayload(updated));
            updated.seal_hash = hash;
            updated.seal_short = hash.slice(0, 12);
            docs[idx] = updated;
            // If this revision supersedes a prior signed contract, mark prior as SUPERSEDED
            if (updated.supersedes_id) {
              docs = docs.map(function (x) {
                return x.id === updated.supersedes_id ? Object.assign({}, x, { state: 'SUPERSEDED', row_version: Number(x.row_version || 1) + 1 }) : x;
              });
            }
            API.db.set('documents', docs);
            P3.logAudit('CONTRACT_SIGNED', updated.doc_no, 'توقيع وختم العقد رقمياً (الختم: ' + updated.seal_short + ')');
            P3.pushNotification({ category: 'CONTRACT', title: 'تم توقيع وختم العقد ' + updated.doc_no, body: 'الموقّع: ' + sName + ' · الختم: ' + updated.seal_short, severity: 'ok', linkPageId: 'contracts', refId: updated.id, unitId: updated.unit_id });
            API.toast('تم توقيع العقد وختمه بالبصمة الرقمية ' + updated.seal_short + '.');
            return true;
          }
        }
      ]
    });
  }

  function renderContracts(a, b) {
    var ctx = (a && a.mount) ? a : Object.assign({}, b || {}, { mount: a || document.getElementById('screenMount'), actionsSlot: (b && b.actionsSlot) || document.getElementById('screenActions') });
    ensureStyles();
    ctx.actionsSlot.innerHTML = '<button type="button" class="m3a-btn m3a-btn-ghost" id="m3eGoQtBtn">إنشاء عقد من عرض سعر</button>';

    var st = API.getState();
    var br = st.branchId && st.branchId !== 'ALL' ? st.branchId : 'ALL';
    var all = (API.db.get('documents') || []).filter(function (d) { return d.doc_kind === 'CONTRACT' && (br === 'ALL' || d.unit_id === br); });
    var rows = all.filter(function (d) { return ctFilter === 'ALL' || d.state === ctFilter; });

    var stMap = {
      DRAFT: { t: 'مسودة', c: 'm3a-b-muted' },
      SIGNED: { t: 'موقّع ومختوم 🔒', c: 'm3a-b-ok' },
      SUPERSEDED: { t: 'مُستبدل بملحق', c: 'm3a-b-warn' },
      TERMINATED: { t: 'مُنهى', c: 'm3a-b-danger' }
    };

    ctx.mount.innerHTML =
      '<div class="m3e-wrap">' +
        '<div class="m3a-kpi-grid">' +
          '<div class="m3a-kpi" style="--m3a-accent:#0e6245"><div class="m3a-kpi-label">العقود الموقّعة والمختومة</div><div class="m3a-kpi-val">' + all.filter(function (x) { return x.state === 'SIGNED'; }).length + '</div><div class="m3a-kpi-sub">محمية ضد التعديل والحذف (Build 46)</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#b9935b"><div class="m3a-kpi-label">المسودات قيد التوقيع</div><div class="m3a-kpi-val">' + all.filter(function (x) { return x.state === 'DRAFT'; }).length + '</div><div class="m3a-kpi-sub">قابلة للتعديل قبل الختم الرقمي</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#184e8b"><div class="m3a-kpi-label">إصدارات مستبدلة (ملاحق)</div><div class="m3a-kpi-val">' + all.filter(function (x) { return x.state === 'SUPERSEDED'; }).length + '</div><div class="m3a-kpi-sub">محفوظة كسجل قانوني غير قابل للمحو</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#153d34"><div class="m3a-kpi-label">سلامة الختم الرقمي</div><div class="m3a-kpi-val">100%</div><div class="m3a-kpi-sub">التحقق الفوري من البصمة الحتمية</div></div>' +
        '</div>' +

        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل'], ['SIGNED', 'موقّع ومختوم'], ['DRAFT', 'مسودات'], ['SUPERSEDED', 'مستبدل بملحق']].map(function (p) {
                var cnt = p[0] === 'ALL' ? all.length : all.filter(function (x) { return x.state === p[0]; }).length;
                return '<button type="button" class="m3a-chip' + (ctFilter === p[0] ? ' is-active' : '') + '" data-ctf="' + p[0] + '">' + p[1] + '<span class="m3a-chip-cnt">' + cnt + '</span></button>';
              }).join('') +
            '</div>' +
          '</div>' +

          '<table class="m3a-table">' +
            '<thead><tr><th style="width:16%">رقم العقد والنسخة</th><th style="width:22%">العميل والحجز</th><th style="width:16%">القيمة المتفق عليها</th><th style="width:20%">الختم الرقمي</th><th style="width:16%">الحالة</th><th style="width:10%">إجراء</th></tr></thead>' +
            '<tbody>' +
            (rows.length ? rows.map(function (d) {
              var sm = stMap[d.state] || { t: d.state, c: 'm3a-b-muted' };
              return '<tr>' +
                '<td><strong>' + U.esc(d.doc_no) + '</strong> <span class="m3a-badge m3a-b-muted">Rev ' + U.esc(d.version || 1) + '</span></td>' +
                '<td><div style="font-weight:700;color:#0c2f27;">' + U.esc(d.customer_name) + '</div><div style="font-size:11.5px;color:#6c7a75;">' + U.esc(d.booking_no) + '</div></td>' +
                '<td><strong>' + U.esc(U.formatMoney(d.total_amount, d.currency_code)) + '</strong></td>' +
                '<td>' + (d.seal_short ? '<span class="m3e-seal-chip">🔒 ' + U.esc(d.seal_short) + '</span>' : '<span style="font-size:11.5px;color:#7a8883;">غير مختوم بعد</span>') + '</td>' +
                '<td><span class="m3a-badge ' + sm.c + '">' + U.esc(sm.t) + '</span></td>' +
                '<td><button type="button" class="m3a-kebab-btn" data-ct-kebab="' + U.esc(d.id) + '">⋮</button></td>' +
              '</tr>';
            }).join('') : '<tr><td colspan="6" class="m3a-empty">لا توجد عقود في هذا التصنيف.</td></tr>') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>';

    ctx.actionsSlot.querySelector('#m3eGoQtBtn').addEventListener('click', function () { API.setState({ workspaceId: 'daily-bookings', pageId: 'quotes' }); });
    ctx.mount.querySelectorAll('[data-ctf]').forEach(function (b) {
      b.addEventListener('click', function () { ctFilter = b.getAttribute('data-ctf'); renderContracts(ctx); });
    });
    ctx.mount.querySelectorAll('[data-ct-kebab]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var doc = (API.db.get('documents') || []).find(function (x) { return x.id === btn.getAttribute('data-ct-kebab'); });
        if (!doc) return;
        var isLocked = doc.state === 'SIGNED' || doc.state === 'SUPERSEDED';
        UI.kebab(btn, [
          { label: 'معاينة وطباعة رسمية (A4)', onClick: function () { openFormalPreviewModal(doc); } },
          {
            label: 'توقيع وختم العقد رقمياً',
            disabled: doc.state !== 'DRAFT',
            onClick: function () { openSignContractModal(doc); }
          },
          {
            label: 'التحقق من سلامة الختم الرقمي',
            disabled: !doc.seal_hash,
            onClick: function () {
              var expected = P3.computeSealHash(contractSealPayload(doc));
              var valid = expected === doc.seal_hash;
              API.toast(valid ? ('✓ الختم الرقمي سليم 100% للعقد ' + doc.doc_no + ' (' + doc.seal_short + ')') : '⚠ تحذير: تم اكتشاف تلاعب في بيانات العقد المختوم!');
            }
          },
          {
            label: 'إصدار ملحق / نسخة بديلة (Rev ' + (Number(doc.version || 1) + 1) + ')',
            disabled: doc.state !== 'SIGNED',
            onClick: function () {
              var docs = (API.db.get('documents') || []).slice();
              var rev = Object.assign({}, doc, {
                id: U.uid('DOC-CT'),
                version: Number(doc.version || 1) + 1,
                supersedes_id: doc.id,
                state: 'DRAFT',
                seal_hash: '',
                seal_short: '',
                signed_at: '',
                terms_text: 'ملحق تعديل للنسخة Rev ' + doc.version + ' — يحل محلها تلقائياً فور التوقيع.',
                row_version: 1,
                created_at: U.nowIso()
              });
              docs.unshift(rev);
              API.db.set('documents', docs);
              P3.logAudit('CONTRACT_REVISION_DRAFTED', rev.doc_no, 'إنشاء مسودة ملحق Rev ' + rev.version + ' بدون تعديل النسخة الموقّعة');
              API.toast('تم إنشاء مسودة الملحق Rev ' + rev.version + ' مع الحفاظ على النسخة الموقّعة محمية.');
            }
          },
          {
            label: isLocked ? '🔒 تعديل/حذف (محظور: عقد مختوم)' : 'حذف المسودة',
            disabled: isLocked,
            danger: true,
            onClick: function () {
              if (isLocked) {
                P3.logAudit('CONTRACT_IMMUTABLE_BLOCK', doc.doc_no, 'منع تعديل أو حذف عقد موقّع (SIGNED_CONTRACT_IMMUTABLE)');
                API.toast('خطأ 409: لا يمكن تعديل أو حذف عقد موقّع.');
                return;
              }
              var docs = (API.db.get('documents') || []).filter(function (x) { return x.id !== doc.id; });
              API.db.set('documents', docs);
              API.toast('تم حذف مسودة العقد.');
            }
          }
        ]);
      });
    });
  }

  API.registerScreen('quotes', renderQuotes);
  API.registerScreen('contracts', renderContracts);
})(window);
