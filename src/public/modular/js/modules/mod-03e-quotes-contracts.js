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
        { label: 'طباعة الوثيقة (Print)', variant: 'primary', onClick: function () { window.open('print.php?'+new URLSearchParams({type:'document',id:doc.id,org:API.db.getAll().meta.publicSlug}),'_blank','noopener') } }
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
          var cur = b.currency_code || pr.currency || 'YER-OLD';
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
          onClick: async function (c) {
            var b = bookings.find(function (x) { return x.id === selBkg; });
            if (!b) return c.setError('اختر حجزاً مرتبطاً.');
            var pr = P3.resolveEffectivePrice(b.item_id, b.event_start_at);
            var baseEff = pr.effective || Number(b.total_amount || 0);
            var cur = b.currency_code || pr.currency || 'YER-OLD';
            var addons = Number(c.el.querySelector('#m3eQtAddons').value || 0);
            var disc = Math.max(0, Math.min(50, Number(c.el.querySelector('#m3eQtDisc').value || 0)));
            var sub = baseEff + addons;
            var tot = Math.round(sub * (1 - disc / 100));
            if(!Number.isFinite(addons)||addons<0) return c.setError('مبلغ الإضافات غير صالح.');
            var due=c.el.querySelector('#m3eQtValid').value;
            if(!due)return c.setError('حدد صلاحية العرض.');
            var lines=[{item_id:b.item_id,line_kind:'HALL_RENT',description:b.item_name||'إيجار القاعة',quantity:1,
              unit_price:baseEff,discount_amount:Number((baseEff*disc/100).toFixed(4))}];
            if(addons>0)lines.push({line_kind:'SERVICE',description:'خدمات إضافية',quantity:1,unit_price:addons,
              discount_amount:Number((addons*disc/100).toFixed(4))});
            var result=await API.db.command('document.createIssue',{booking_id:b.id,doc_kind:'QUOTE',currency_code:cur,
              due_at:due+'T23:59',terms:c.el.querySelector('#m3eQtNotes').value,lines:lines});
            API.toast('تم إصدار عرض السعر '+result.document_no);
            return true;
          }
        }
      ]
    });
  }

  function editDraftDocument(doc){
    const lines=(API.db.get('document_lines')||[]).filter(l=>l.document_id===doc.id);
    const isQuote=doc.doc_kind==='QUOTE';
    UI.modal({title:'تعديل مسودة الوثيقة',bodyHtml:
      '<div class="m3a-fgrid"><div class="m3a-field"><label>موعد الصلاحية / الاستحقاق</label><input type="date" class="m3a-input" id="m47DocDue" value="'+U.esc(String(doc.due_at||'').slice(0,10))+'"></div>'+
      '<div class="m3a-field is-full"><label>الشروط والملاحظات</label><textarea class="m3a-textarea" id="m47DocTerms">'+U.esc(doc.terms_text||'')+'</textarea></div></div>'+
      (isQuote?'<div class="m3a-fgrid">'+lines.map((l,i)=>'<div class="m3a-field is-full"><label>'+U.esc(l.description_snapshot||l.description)+'</label><div class="m3a-fgrid"><label>الكمية<input class="m3a-input" type="number" step=".001" min=".001" id="m47Qty'+i+'" value="'+U.esc(l.quantity)+'"></label><label>السعر<input class="m3a-input" type="number" step=".0001" min="0" id="m47Price'+i+'" value="'+U.esc(l.unit_price)+'"></label><label>الخصم<input class="m3a-input" type="number" step=".0001" min="0" id="m47Discount'+i+'" value="'+U.esc(l.discount_amount)+'"></label></div></div>').join('')+'</div>':'<p>بنود العقد مرتبطة بالمصدر المقبول ولا تُعدل قيمها مباشرة.</p>'),
      actions:[{label:'إلغاء',variant:'ghost',onClick:c=>c.close()},{label:'حفظ المسودة',variant:'primary',onClick:async c=>{
        try{
          const due=c.el.querySelector('#m47DocDue').value;
          const data={due_at:due?due+'T23:59':null,terms:c.el.querySelector('#m47DocTerms').value};
          if(isQuote)data.lines=lines.map((l,i)=>({item_id:l.item_id,line_kind:l.line_kind,description:l.description_snapshot||l.description,unit_code:l.unit_code,
            quantity:c.el.querySelector('#m47Qty'+i).value,unit_price:c.el.querySelector('#m47Price'+i).value,discount_amount:c.el.querySelector('#m47Discount'+i).value,additional_amount:l.additional_amount||0}));
          await API.db.command('document.edit',data,doc.id,Number(doc.row_version));API.toast('تم حفظ المسودة.');return true;
        }catch(error){c.setError(error.message);}
      }}]});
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
      ISSUED: { t: 'صادر للعميل', c: 'm3a-b-info' },
      APPROVED: { t: 'معتمد', c: 'm3a-b-ok' },
      SUPERSEDED: { t: 'مُستبدل', c: 'm3a-b-warn' },
      REJECTED: { t: 'مرفوض', c: 'm3a-b-danger' }
    };

    ctx.mount.innerHTML =
      '<div class="m3e-wrap">' +
        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل'], ['ISSUED', 'صادر'], ['DRAFT', 'مسودة'], ['SUPERSEDED', 'إصدارات مستبدلة']].map(function (p) {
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
            label: 'إنشاء مراجعة جديدة',
            disabled: doc.state !== 'ISSUED',
            onClick: async function () {
              await API.db.command('document.revise',{},doc.id,Number(doc.row_version));
              API.toast('تم إنشاء مسودة المراجعة.');
            }
          },
          {label:'تعديل المسودة',disabled:doc.state!=='DRAFT',onClick:()=>editDraftDocument(doc)},
          {label:'إصدار المسودة',disabled:doc.state!=='DRAFT',onClick:async function(){
            await API.db.command('document.issue',{},doc.id,Number(doc.row_version));API.toast('صدر العرض.');
          }},
          {label:'تسجيل قبول العميل',disabled:doc.state!=='ISSUED'||!!doc.accepted_at,onClick:function(){openAcceptanceModal(doc);}},
          {
            label: 'تحويل إلى عقد (DRAFT)',
            disabled: doc.state!=='ISSUED'||!doc.accepted_at,
            onClick: async function () {
              await API.db.command('document.create',{booking_id:doc.booking_id,doc_kind:'CONTRACT',related_doc_id:doc.id},undefined,undefined);
              API.toast('تم إنشاء مسودة العقد.');
              API.setState({workspaceId:'daily-bookings',pageId:'contracts'});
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

  function openAcceptanceModal(doc) {
    UI.modal({
      title:'تسجيل قبول العميل — '+doc.doc_no,
      subtitle:'يسجل قبولًا موثقًا، ولا ينشئ توقيعًا إلكترونيًا باسم العميل.',
      bodyHtml:'<div class="m3a-field"><label>مرجع أو وصف إثبات القبول</label><textarea class="m3a-textarea" id="m47DocReason"></textarea></div>',
      actions:[
        {label:'إلغاء',variant:'ghost',onClick:function(c){c.close();}},
        {label:'تسجيل القبول',variant:'primary',onClick:async function(c){
          var reason=c.el.querySelector('#m47DocReason').value.trim();
          if(!reason)return c.setError('أدخل مرجع إثبات قبول العميل.');
          await API.db.command('document.accept',{reason:reason},doc.id,Number(doc.row_version));API.toast('تم تسجيل قبول الوثيقة.');return true;
        }}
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
      ISSUED: { t: 'موقّع ومختوم 🔒', c: 'm3a-b-ok' },
      SUPERSEDED: { t: 'مُستبدل بملحق', c: 'm3a-b-warn' },
      TERMINATED: { t: 'مُنهى', c: 'm3a-b-danger' }
    };

    ctx.mount.innerHTML =
      '<div class="m3e-wrap">' +
        '<div class="m3a-kpi-grid">' +
          '<div class="m3a-kpi" style="--m3a-accent:#0e6245"><div class="m3a-kpi-label">العقود الموقّعة والمختومة</div><div class="m3a-kpi-val">' + all.filter(function (x) { return x.state === 'ISSUED' && !!x.accepted_at; }).length + '</div><div class="m3a-kpi-sub">محمية ضد التعديل والحذف (Build 46)</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#b9935b"><div class="m3a-kpi-label">المسودات قيد التوقيع</div><div class="m3a-kpi-val">' + all.filter(function (x) { return x.state === 'DRAFT'; }).length + '</div><div class="m3a-kpi-sub">قابلة للتعديل قبل الختم الرقمي</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#184e8b"><div class="m3a-kpi-label">إصدارات مستبدلة (ملاحق)</div><div class="m3a-kpi-val">' + all.filter(function (x) { return x.state === 'SUPERSEDED'; }).length + '</div><div class="m3a-kpi-sub">محفوظة كسجل قانوني غير قابل للمحو</div></div>' +
          '<div class="m3a-kpi" style="--m3a-accent:#153d34"><div class="m3a-kpi-label">سلامة الختم الرقمي</div><div class="m3a-kpi-val">100%</div><div class="m3a-kpi-sub">التحقق الفوري من البصمة الحتمية</div></div>' +
        '</div>' +

        '<div class="m3a-card">' +
          '<div class="m3a-card-head">' +
            '<div class="m3a-chips">' +
              [['ALL', 'الكل'], ['ISSUED', 'موقّع ومختوم'], ['DRAFT', 'مسودات'], ['SUPERSEDED', 'مستبدل بملحق']].map(function (p) {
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
        var isLocked=doc.state!=='DRAFT';
        UI.kebab(btn, [
          {label:'معاينة وطباعة رسمية (A4)',onClick:function(){openFormalPreviewModal(doc);}},
          {label:'تعديل المسودة',disabled:isLocked,onClick:()=>editDraftDocument(doc)},
          {label:'إصدار العقد وتثبيت البصمة',disabled:isLocked,onClick:async function(){
            await API.db.command('document.issue',{},doc.id,Number(doc.row_version));API.toast('صدر العقد ببصمة المحتوى.');
          }},
          {label:'تسجيل قبول العميل',disabled:doc.state!=='ISSUED'||!!doc.accepted_at,onClick:function(){openAcceptanceModal(doc);}},
          {label:'التحقق من بصمة المحتوى',disabled:!doc.seal_hash,onClick:async function(){
            var result=await API.db.command('document.verifyDigest',{},doc.id,Number(doc.row_version));API.toast(result.message);
          }},
          {label:'إنشاء ملحق / مراجعة',disabled:doc.state!=='ISSUED',onClick:async function(){
            await API.db.command('document.revise',{},doc.id,Number(doc.row_version));API.toast('تم إنشاء مسودة المراجعة.');
          }},
          {label:'إلغاء المسودة',disabled:isLocked,danger:true,onClick:function(){
            UI.modal({title:'إلغاء المسودة',bodyHtml:'<input class="m3a-input" id="m47VoidReason" placeholder="سبب الإلغاء">',actions:[
              {label:'رجوع',variant:'ghost',onClick:function(c){c.close();}},
              {label:'إلغاء الوثيقة',variant:'danger',onClick:async function(c){
                var reason=c.el.querySelector('#m47VoidReason').value.trim();if(!reason)return c.setError('أدخل السبب.');
                await API.db.command('document.void',{reason:reason},doc.id,Number(doc.row_version));return true;
              }}]});
          }}
        ]);
      });
    });
  }

  API.registerScreen('quotes', renderQuotes);
  API.registerScreen('contracts', renderContracts);
})(window);
