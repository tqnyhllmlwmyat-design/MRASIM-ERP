(function (global) {
  'use strict';

  const ROLES = [
    { id: 'OWNER', label: 'المالك', desc: 'صلاحية كاملة (*)', defaultWs: 'daily-bookings', defaultPage: 'dashboard', perms: ['*'] },
    { id: 'BOOKINGS', label: 'الحجوزات', desc: 'التقويم والطلبات والعقود وعرض الكتالوج', defaultWs: 'daily-bookings', defaultPage: 'calendar', perms: ['catalog.view', 'bookings', 'confirm', 'documents'] },
    { id: 'OPERATIONS', label: 'التشغيل', desc: 'المناسبات والمهام وأوامر العمل والموردون', defaultWs: 'operations', defaultPage: 'events-schedule', perms: ['operations', 'inspect', 'suppliers', 'bookings.view', 'catalog.view'] },
    { id: 'FINANCE', label: 'المالية', desc: 'الفواتير والقبض والصرف والخزينة والتقارير', defaultWs: 'finance', defaultPage: 'invoices', perms: ['finance', 'approve', 'pay', 'reports', 'documents'] },
    { id: 'REVIEWER', label: 'المراجع', desc: 'الموافقات والرقابة والتدقيق والتقارير', defaultWs: 'daily-bookings', defaultPage: 'approvals', perms: ['approve', 'reports', 'audit', 'inspect'] },
    { id: 'SUPPLIER', label: 'المورد', desc: 'مقيّد ببوابة الموردين فقط', defaultWs: null, defaultPage: null, perms: ['portal'] }
  ];

  const BRANCHES = [
    { id: 'BR-SAN', code: 'ORG-01', label: 'الفرع الرئيسي · صنعاء' },
    { id: 'BR-ADN', code: 'ORG-02', label: 'فرع عدن الساحلي' },
    { id: 'BR-TAZ', code: 'ORG-03', label: 'فرع تعز المركزي' }
  ];

  /*
   * Hierarchical RBAC matcher:
   * - '*' grants everything.
   * - 'SUPPLIER' is strictly locked to 'portal'.
   * - 'any' grants all non-supplier admin roles.
   * - Base key 'catalog' satisfies 'catalog' AND 'catalog.view', 'catalog.edit', 'catalog.price', etc.
   * - Granular key 'catalog.view' satisfies ONLY 'catalog.view' (NOT 'catalog.price' or 'catalog.publish').
   */
  function hasPermission(role, requiredPerm) {
    if (!role) return false;
    if (role.id === 'SUPPLIER') return requiredPerm === 'portal';
    if (Array.isArray(requiredPerm)) return requiredPerm.some(p => hasPermission(role, p));
    if (requiredPerm === 'any') return true;
    const perms = role.perms || [];
    if (perms.includes('*')) return true;
    if (perms.includes(requiredPerm)) return true;
    const base = requiredPerm.split('.')[0];
    if (perms.includes(base)) return true;
    return false;
  }

  /*
   * Controlled Arabic text normalizer (hamza + alif maqsura + diacritics only;
   * avoids destructive stripping of ة or ال so meanings stay accurate).
   */
  function normalizeArabic(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
      .replace(/[أإآ]/g, 'ا')
      .replace(/ى/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim();
  }

  const WORKSPACES = [
    {
      id: 'daily-bookings',
      title: 'الحجوزات والاستقبال',
      shortTitle: 'الحجوزات',
      cadence: 'عمل يومي · 364 يوماً',
      icon: 'calendar',
      sections: [
        {
          title: 'المتابعة اليومية',
          pages: [
            { num: '01', id: 'dashboard', title: 'لوحة القيادة التنفيذية', icon: 'gauge', perm: 'any', route: '/daily/dashboard', tables: ['bookings', 'approvals', 'financial_operations'], keywords: ['الرئيسية', 'ملخص', 'احصائيات', 'متابعة', 'مؤشرات', 'اليوم'], subtitle: 'ملخص التشغيل اليومي، نسب الإشغال، التنبيهات العاجلة، وحالة المنشأة.' },
            { num: '02', id: 'approvals', title: 'مركز الموافقات والاعتمادات', icon: 'checkBadge', perm: 'approve', route: '/daily/approvals', tables: ['approvals'], keywords: ['موافقة', 'اعتماد', 'موافقات', 'قرارات', 'طلبات اعتماد'], subtitle: 'إدارة قرارات الاعتماد العشرة مع قواعد الفصل بين الصلاحيات والرجوع والاعتماد الجزئي.' },
            { num: '03', id: 'notifications', title: 'الإشعارات الشخصية والتنبيهات', icon: 'bell', perm: 'any', route: '/daily/notifications', tables: ['notifications'], keywords: ['اشعار', 'اشعارات', 'تنبيه', 'تنبيهات', 'رسائل'], subtitle: 'إشعارات المستخدم الشخصية وسجل التنبيهات المرتبطة بالأحداث.' }
          ]
        },
        {
          title: 'الاستقبال والإتاحة والحجوزات',
          pages: [
            { num: '04', id: 'calendar', title: 'تقويم الإتاحة والحجوزات', icon: 'calendar', perm: 'bookings.view', route: '/bookings/calendar', tables: ['bookings', 'calendar_blocks', 'catalog_items'], keywords: ['تقويم', 'اتاحة', 'تاريخ', 'حجز جديد', 'فحص موعد', 'قاعة متاحة', 'عرس', 'مناسبة'], subtitle: 'فحص الإتاحة وحساب التعارضات الفعلي شامل وقت التجهيز والتنظيف.' },
            { num: '05', id: 'bookings-list', title: 'سجل الحجوزات والطلبات', icon: 'fileText', perm: 'bookings.view', route: '/bookings/list', tables: ['bookings', 'customers'], keywords: ['حجز', 'حجز جديد', 'اضافة حجز', 'تسجيل حجز', 'طلب حجز', 'طلبات الفروع', 'زفاف', 'عرس', 'مناسبة', 'حجوزات'], subtitle: 'دورة الحجز الكاملة وطلبات الفروع من الاستفسار حتى التأكيد والترحيل للتشغيل.' },
            { num: '06', id: 'holds-alternatives', title: 'الاحتفاظات والبدائل', icon: 'clock', perm: 'bookings', route: '/bookings/holds', tables: ['bookings'], keywords: ['احتفاظ', 'حجز مؤقت', 'بديل', 'بدائل', 'تعارض', 'مهلة'], subtitle: 'إدارة الاحتفاظات المؤقتة بالعداد التنازلي واقتراح البدائل عند التعارض.' },
            { num: '07', id: 'customers', title: 'سجل العملاء', icon: 'users', perm: 'bookings', route: '/bookings/customers', tables: ['customers'], keywords: ['عميل', 'عملاء', 'زبون', 'زبائن', 'اضافة عميل', 'ملف عميل'], subtitle: 'ملفات العملاء، بيانات التواصل الموثقة، وتاريخ الحجوزات.' },
            { num: '08', id: 'complaints', title: 'الشكاوى والمتابعة', icon: 'messageAlert', perm: 'bookings', route: '/bookings/complaints', tables: ['complaints', 'bookings'], keywords: ['شكوى', 'شكاوي', 'الشكاوى', 'ملاحظات', 'بلاغ', 'متابعة عميل'], subtitle: 'تسجيل شكاوى العملاء وملاحظات ما بعد المناسبة وتتبع معالجتها.' },
            { num: '09', id: 'calendar-blocks', title: 'حظر التواريخ والصيانة', icon: 'ban', perm: 'bookings', route: '/bookings/blocks', tables: ['calendar_blocks'], keywords: ['حظر', 'اغلاق قاعة', 'صيانة قاعة', 'اجازة', 'منع حجز'], subtitle: 'إغلاق القاعات والموارد للصيانة أو الإجازات ومنع الحجز خلالها.' }
          ]
        },
        {
          title: 'الوثائق التعاقدية',
          pages: [
            { num: '10', id: 'quotes', title: 'عروض الأسعار', icon: 'fileText', perm: 'documents', route: '/bookings/quotes', tables: ['documents', 'document_lines'], keywords: ['عرض سعر', 'عروض اسعار', 'تسعيرة', 'تكلفة', 'استفسار سعر'], subtitle: 'إصدار وتعديل عروض الأسعار واعتمادها قبل التحويل لعقد أو فاتورة.' },
            { num: '11', id: 'contracts', title: 'العقود والمراجعات', icon: 'checkBadge', perm: 'documents', route: '/bookings/contracts', tables: ['documents', 'attachments'], keywords: ['عقد', 'عقود', 'اتفاقية', 'توقيع', 'مراجعة عقد'], subtitle: 'إدارة العقود، سلسلة النسخ المعدّلة (SUPERSEDED)، والمرفقات.' }
          ]
        }
      ]
    },
    {
      id: 'operations',
      title: 'التشغيل والموردون',
      shortTitle: 'التشغيل',
      cadence: 'عمل يومي · تنفيذ المناسبات',
      icon: 'clipboard',
      sections: [
        {
          title: 'تنفيذ المناسبات الميداني',
          pages: [
            { num: '12', id: 'events-schedule', title: 'جدول المناسبات والتشغيل', icon: 'calendar', perm: 'operations', route: '/ops/schedule', tables: ['bookings'], keywords: ['مناسبات اليوم', 'جدول تشغيل', 'حفل', 'عرس اليوم', 'تشغيل'], subtitle: 'متابعة جدول المناسبات اليومية وبدء التشغيل بعد تحقق الجاهزية.' },
            { num: '13', id: 'internal-tasks', title: 'المهام الداخلية للفريق', icon: 'listChecks', perm: 'operations', route: '/ops/internal-tasks', tables: ['internal_tasks', 'bookings'], keywords: ['مهام', 'المهام', 'مهمة', 'تنظيف', 'اضاءة', 'كهرباء', 'تجهيز داخلي', 'موظفين'], subtitle: 'توزيع ومتابعة مهام فريق القاعة الداخلي (تنظيف، إضاءة، صوت، استقبال).' },
            { num: '14', id: 'work-orders', title: 'أوامر العمل للموردين', icon: 'clipboard', perm: 'operations', route: '/ops/work-orders', tables: ['work_orders', 'work_order_lines', 'suppliers', 'bookings', 'approvals'], keywords: ['امر عمل', 'اوامر عمل', 'توريد', 'كوشة', 'تصوير', 'استلام وفحص', 'فحص توريد'], subtitle: 'إصدار أوامر العمل للموردين، إثبات التسليم، والفحص والقبول الجزئي أو الكلي.' },
            { num: '15', id: 'readiness-handover', title: 'فحص الجاهزية والتسليم', icon: 'checkBadge', perm: 'inspect', route: '/ops/readiness', tables: ['work_orders', 'work_order_lines', 'bookings', 'internal_tasks', 'approvals'], keywords: ['جاهزية', 'فحص قاعة', 'تسليم قاعة', 'استلام قاعة', 'تفتيش'], subtitle: 'قوائم فحص الجاهزية والاستلام والتسليم قبل بدء المناسبة وبعدها.' },
            { num: '16', id: 'event-closure', title: 'إقفال المناسبات والاستثناءات', icon: 'lock', perm: 'operations', route: '/ops/closure', tables: ['bookings', 'work_orders', 'internal_tasks', 'complaints', 'financial_operations', 'approvals'], keywords: ['اقفال مناسبة', 'اغلاق حفل', 'اضرار', 'استثناءات', 'انهاء'], subtitle: 'إقفال المناسبة بعد إتمام أوامر العمل والاعتراف بالإيراد وتسجيل الاستثناءات.' }
          ]
        },
        {
          title: 'الموردون والمستفيدون',
          pages: [
            { num: '17', id: 'suppliers', title: 'دليل الموردين', icon: 'truck', perm: 'suppliers', featureFlag: 'suppliers', route: '/ops/suppliers', tables: ['suppliers', 'work_orders'], keywords: ['مورد', 'موردين', 'شركاء', 'اضافة مورد', 'متعهد'], subtitle: 'تسجيل الموردين، التصنيفات، وحالة التعاقد والتوريد.' },
            { num: '18', id: 'beneficiaries', title: 'حسابات المستفيدين والاعتماد', icon: 'shield', perm: ['suppliers', 'approve'], route: '/ops/beneficiaries', tables: ['beneficiaries', 'suppliers', 'approvals'], keywords: ['مستفيد', 'حساب بنكي', 'تحويل مورد', 'توثيق حساب'], subtitle: 'توثيق الحسابات البنكية للموردين باعتماد مستقل (Maker-Checker).' }
          ]
        }
      ]
    },
    {
      id: 'finance',
      title: 'الإدارة المالية والتقارير',
      shortTitle: 'المالية',
      cadence: 'عمل يومي · التحصيل والصرف',
      icon: 'landmark',
      sections: [
        {
          title: 'الإيرادات والقبض',
          pages: [
            { num: '19', id: 'invoices', title: 'الفواتير والإشعارات الدائنة', icon: 'receipt', perm: 'finance', route: '/finance/invoices', tables: ['documents', 'document_lines', 'financial_operations', 'ledger_entries'], keywords: ['فاتورة', 'فواتير', 'اشعار دائن', 'مطالبة', 'مبيعات'], subtitle: 'إصدار الفواتير ومنع إلغاء الفواتير الصادرة إلا عبر إشعار دائن رسمي.' },
            { num: '20', id: 'receipts', title: 'سندات القبض والمطابقة', icon: 'wallet', perm: 'finance', route: '/finance/receipts', tables: ['financial_operations', 'documents', 'financial_accounts', 'ledger_entries'], keywords: ['قبض', 'سند قبض', 'تحصيل', 'دفعة', 'عربون', 'مطابقة بنكية'], subtitle: 'تحصيل الدفعات والعربون، التحقق والمطابقة البنكية، وتطبيق السندات على الفواتير.' },
            { num: '21', id: 'deposits-refunds', title: 'التأمينات والاسترداد', icon: 'shield', perm: ['finance', 'approve'], route: '/finance/deposits', tables: ['financial_operations', 'bookings', 'work_order_lines', 'approvals', 'ledger_entries'], keywords: ['تامين', 'تامينات', 'استرداد', 'ارجاع', 'استقطاع اضرار'], subtitle: 'إدارة مبالغ التأمين، الاستقطاع للأضرار، والاسترداد ضمن الرصيد المتبقي.' }
          ]
        },
        {
          title: 'المصروفات ومستحقات الموردين',
          pages: [
            { num: '22', id: 'expenses-advances', title: 'المصروفات والسلف والتسويات', icon: 'receipt', perm: ['finance', 'approve'], route: '/finance/expenses', tables: ['financial_operations', 'staff_advances', 'financial_accounts', 'approvals', 'ledger_entries'], keywords: ['مصروف', 'مصروفات', 'سلفة', 'سلف', 'تسوية', 'نفقات'], subtitle: 'قيد المصروفات التشغيلية، السلف النقدية، وتسويتها أو عكس القيود.' },
            { num: '23', id: 'supplier-payouts', title: 'مستحقات وصرف الموردين', icon: 'truck', perm: ['pay', 'approve'], featureFlag: 'suppliers', route: '/finance/payouts', tables: ['financial_operations', 'suppliers', 'beneficiaries', 'work_orders', 'approvals', 'ledger_entries'], keywords: ['صرف', 'مستحقات مورد', 'دفع مورد', 'حوالة مورد', 'سند صرف'], subtitle: 'اعتماد وتنفيذ صرف الموردين بفصل الصلاحيات الثلاثي والتحقق من المستفيد.' }
          ]
        },
        {
          title: 'الخزينة والإقفال والتقارير',
          pages: [
            { num: '24', id: 'cash-accounts', title: 'الصناديق والحسابات والتحويلات', icon: 'wallet', perm: ['finance', 'approve', 'pay', 'audit'], route: '/finance/cash', tables: ['financial_accounts', 'financial_operations', 'ledger_entries'], keywords: ['صندوق', 'صناديق', 'خزينة', 'حساب بنكي', 'تحويل داخلي', 'كاش'], subtitle: 'الصناديق والبنوك ومنع التحويل بين عملات مختلفة.' },
            { num: '25', id: 'cash-close', title: 'إقفال اليومية والصناديق', icon: 'lock', perm: ['finance', 'approve', 'audit'], route: '/finance/cash-close', tables: ['cash_closes', 'financial_accounts', 'financial_operations', 'approvals', 'ledger_entries'], keywords: ['اقفال صندوق', 'جرد يومي', 'اقفال يومية', 'كشف صندوق'], subtitle: 'جرد وإقفال الصناديق اليومي ومنع التداخل وطباعة كشف الإقفال.' },
            { num: '26', id: 'general-ledger', title: 'دفتر الأستاذ والقيود', icon: 'landmark', perm: ['finance', 'approve', 'audit'], route: '/finance/ledger', tables: ['ledger_entries', 'financial_operations', 'documents', 'cash_closes'], keywords: ['استاذ عام', 'قيود', 'محاسبة', 'ميزان مراجعة', 'دفتر'], subtitle: 'القيود المحاسبية المتوازنة لكل عملة وحسابات الأرصدة وميزان المراجعة.' },
            { num: '27', id: 'reports', title: 'مركز التقارير العام', icon: 'barChart', perm: 'reports', route: '/finance/reports', tables: ['bookings', 'financial_operations', 'ledger_entries', 'documents', 'cash_closes', 'staff_advances'], keywords: ['تقرير', 'تقارير', 'ايرادات', 'اشغال', 'ارباح', 'تحليل'], subtitle: 'تقارير الإيرادات والإشغال والمستحقات والأداء التشغيلي حسب صلاحية المستخدم.' }
          ]
        }
      ]
    },
    {
      id: 'catalog',
      title: 'الكتالوج والتسعير',
      shortTitle: 'الكتالوج',
      cadence: 'إدارة القاعات والخدمات · 10 شاشات',
      icon: 'layers',
      sections: [
        {
          title: 'النظرة العامة والتصنيف',
          pages: [
            { num: '28', id: 'catalog-overview', title: 'نظرة عامة على الكتالوج', icon: 'gauge', perm: 'catalog.view', route: '/catalog/overview', tables: ['catalog_items'], keywords: ['كتالوج', 'ملخص القاعات', 'جاهزية نشر'], subtitle: 'ملخص عناصر الكتالوج، التوزيع حسب الفرع والنوع، وجاهزية النشر.' },
            { num: '29', id: 'catalog-types', title: 'الأنواع والتصنيفات', icon: 'grid', perm: 'catalog.manage', route: '/catalog/types', tables: ['catalog_items'], keywords: ['انواع', 'تصنيف', 'تصنيفات', 'وحدات تسعير'], subtitle: 'إدارة التصنيفات والأنواع المعتمدة ووحدات التسعير الافتراضية.' }
          ]
        },
        {
          title: 'القاعات والأصول والخدمات',
          pages: [
            { num: '30', id: 'halls', title: 'القاعات الرئيسية', icon: 'building', perm: 'catalog.view', route: '/catalog/halls', tables: ['catalog_items'], keywords: ['قاعة', 'قاعات', 'صالة', 'اضافة قاعة', 'سعة القاعة'], subtitle: 'القاعات الكبرى بالسعة وأوقات التجهيز والتنظيف وقيود الحذف الآمن.' },
            { num: '31', id: 'hall-sections', title: 'الأجنحة والأقسام', icon: 'layers', perm: 'catalog.view', route: '/catalog/sections', tables: ['catalog_items'], keywords: ['جناح', 'اجنحة', 'قسم قاعة', 'قاعة فرعية', 'قاعة ام'], subtitle: 'الأقسام والأجنحة المرتبطة بالقاعة الأم (parent_id) وسعتها المستقلة.' },
            { num: '32', id: 'exclusive-assets', title: 'الموارد الحصرية والمرافق', icon: 'sparkles', perm: 'catalog.view', route: '/catalog/assets', tables: ['catalog_items'], keywords: ['مورد حصري', 'مرفق', 'مرافق', 'سيارة زفاف', 'مواقف', 'معدات'], subtitle: 'الأصول الحصرية القابلة للحجز والمرافق المساندة المرتبطة بالفرع.' },
            { num: '33', id: 'services', title: 'الخدمات والإضافات', icon: 'box', perm: 'catalog.view', route: '/catalog/services', tables: ['catalog_items'], keywords: ['خدمة', 'خدمات', 'اضافة خدمة', 'ضيافة', 'تصوير', 'زهور', 'تجهيزات'], subtitle: 'الضيافة والتصوير والزهور والتجهيزات مع تحديد نطاق الإتاحة للقاعات.' },
            { num: '34', id: 'packages', title: 'الباقات والعروض', icon: 'package', perm: 'catalog.view', route: '/catalog/packages', tables: ['catalog_items'], keywords: ['باقة', 'باقات', 'عرض ترويجي', 'خصم', 'عروض'], subtitle: 'تجميع القاعات والخدمات في باقات متكاملة مع فصل الباقات عن العروض الترويجية.' }
          ]
        },
        {
          title: 'التسعير والوسائط والنشر',
          pages: [
            { num: '35', id: 'pricing-rules', title: 'التسعير والقواعد الموسمية', icon: 'tag', perm: 'catalog.price', route: '/catalog/pricing', tables: ['catalog_items'], keywords: ['سعر', 'اسعار', 'تسعير', 'مواسم', 'ذروة', 'ساعات خدمة'], subtitle: 'تسعير المواسم وأيام الذروة وساعات الخدمة وقواعد الحساب التلقائي.' },
            { num: '36', id: 'media-library', title: 'الوسائط والصور', icon: 'image', perm: 'catalog.edit', route: '/catalog/media', tables: ['attachments', 'catalog_items'], keywords: ['صورة', 'صور', 'وسائط', 'معرض', 'رفع صور'], subtitle: 'رفع وإدارة صور القاعات والعناصر وتعيين الصورة الرئيسية.' },
            { num: '37', id: 'digital-portal', title: 'النشر والبوابة الرقمية', icon: 'globe', perm: 'catalog.publish', route: '/catalog/publish', tables: ['catalog_items'], keywords: ['نشر', 'بوابة رقمية', 'معاينة عملاء', 'عرض عام'], subtitle: 'تطبيق بوابة شروط النشر ومعاينة ظهور العناصر في الواجهة الرقمية.' }
          ]
        }
      ]
    },
    {
      id: 'foundation',
      title: 'إدارة المؤسسة والتأسيس',
      shortTitle: 'المؤسسة',
      cadence: 'تُعدّ يوم التأسيس وتُراجع عند الحاجة',
      icon: 'building',
      sections: [
        {
          title: 'المؤسسة والفروع والميزات',
          pages: [
            { num: '38', id: 'org-settings', title: 'بيانات المؤسسة وسياساتها', icon: 'building', perm: 'org', route: '/foundation/org-settings', tables: ['org_units'], keywords: ['مؤسسة', 'منشاة', 'هوية', 'شعار', 'عملة', 'سياسات'], subtitle: 'الهوية المؤسسية، العملات، سياسات الحجز والإلغاء، والضوابط الافتراضية.' },
            { num: '39', id: 'branches', title: 'الفروع والهيكل التنظيمي', icon: 'gitBranch', perm: 'org', route: '/foundation/branches', tables: ['org_units'], keywords: ['فرع', 'فروع', 'اضافة فرع', 'هيكل تنظيمي', 'شجرة فروع'], subtitle: 'شجرة الفروع التنظيمية، إنشاء الفروع، ونقل التبعية الإدارية.' },
            { num: '40', id: 'system-modules', title: 'إعدادات النظام والميزات', icon: 'sliders', perm: 'settings', route: '/foundation/modules', tables: ['org_units'], keywords: ['ميزات', 'تفعيل موردين', 'تفعيل عملاء', 'اعدادات عامة'], subtitle: 'تفعيل وتعطيل الميزات الاختيارية (الموردون، العملاء، البوابة) وإعدادات التشغيل.' }
          ]
        },
        {
          title: 'الأدوار والمستخدمون والصلاحيات',
          pages: [
            { num: '41', id: 'roles', title: 'الأدوار والصلاحيات', icon: 'shield', perm: 'roles', route: '/foundation/roles', tables: ['roles', 'role_permissions'], keywords: ['دور', 'ادوار', 'صلاحية', 'صلاحيات', 'مصفوفة'], subtitle: 'تكوين الأدوار الـ 6 ومفاتيح الصلاحيات الهرمية وقواعد حماية المالك والمورد.' },
            { num: '42', id: 'users', title: 'المستخدمون والحسابات', icon: 'users', perm: 'users', route: '/foundation/users', tables: ['users', 'auth_records'], keywords: ['مستخدم', 'موظف', 'موظفين', 'حساب', 'اضافة مستخدم'], subtitle: 'إدارة حسابات الموظفين وحالات التفعيل والربط بالفروع.' },
            { num: '43', id: 'role-grants', title: 'تعيين الصلاحيات ونطاق الفروع', icon: 'key', perm: 'roles', route: '/foundation/role-grants', tables: ['role_grants'], keywords: ['اسناد', 'تعيين صلاحية', 'نطاق فرع', 'تفويض'], subtitle: 'منح الأدوار المتعددة حسب الفرع مع تواريخ الصلاحية وسقف المقاعد.' }
          ]
        }
      ]
    },
    {
      id: 'ops-maintenance',
      title: 'مركز التشغيل والصيانة',
      shortTitle: 'الصيانة',
      cadence: 'الربط والتصدير · النسخ والرقابة',
      icon: 'wrench',
      sections: [
        {
          title: 'الربط والتصدير والمزامنة',
          pages: [
            { num: '44', id: 'runtime-mode', title: 'إعدادات نمط التشغيل والربط', icon: 'sliders', perm: 'settings', route: '/maintenance/runtime', tables: ['runtime_config', 'org_units'], keywords: ['نمط تشغيل', 'ربط فروع', 'خادم', 'اتصال', 'تفويض'], subtitle: 'ضبط نمط التشغيل (محلي / مركزي)، ربط الفروع، وتفويض العمل دون اتصال.' },
            { num: '45', id: 'app-builder-export', title: 'تصدير حزم الفروع والإعدادات', icon: 'package', perm: 'settings', route: '/maintenance/app-export', actionCapability: 'branchConfigExport', tables: ['branch_export_packages', 'org_units', 'runtime_config'], keywords: ['تصدير', 'حزمة فرع', 'تطبيق', 'تهيئة فرع'], subtitle: 'تجهيز وتصدير حزم تهيئة الفروع وملفات الإعداد الجاهزة للتشغيل (بوابة Build 46).' },
            { num: '46', id: 'sync-queue', title: 'المزامنة والطابور والتعارضات', icon: 'refresh', perm: 'settings', route: '/maintenance/sync', tables: ['sync_queue', 'sync_conflicts', 'runtime_config', 'audit_events'], keywords: ['مزامنة', 'طابور', 'تعارضات', 'نقل بيانات'], subtitle: 'متابعة طابور المزامنة وحل التعارضات وأخطاء النقل بين الفروع.' }
          ]
        },
        {
          title: 'الصيانة والرقابة والتشخيص',
          pages: [
            { num: '47', id: 'backup-restore', title: 'النسخ الاحتياطي والاستعادة', icon: 'database', perm: 'settings', route: '/maintenance/backup', tables: ['backup_snapshots', 'audit_events'], keywords: ['نسخ احتياطي', 'نسخة', 'استعادة', 'باك اب', 'قاعدة بيانات'], subtitle: 'إنشاء النسخ الاحتياطية لقاعدة البيانات والملفات واستعادتها بأمان.' },
            { num: '48', id: 'audit-log', title: 'سجل التدقيق الشامل (قبل / بعد)', icon: 'shield', perm: ['audit', 'settings'], route: '/maintenance/audit', tables: ['audit_events'], keywords: ['تدقيق', 'رقابة', 'سجل عمليات', 'قبل وبعد', 'مراجعة'], subtitle: 'تتبع كل عملية إدارية ومالية بمقارنة القيم قبل التعديل وبعده.' },
            { num: '49', id: 'system-health', title: 'صحة النظام وسجل التشخيص', icon: 'activity', perm: ['audit', 'settings'], route: '/maintenance/health', tables: ['diagnostic_runs', 'audit_events', 'sync_queue', 'backup_snapshots'], keywords: ['صحة النظام', 'تشخيص', 'حزم مركبة', 'حالة الخادم'], subtitle: 'فحص سلامة الوحدات المركّبة فوق النواة وحالة التخزين المحلي والقدرات.' }
          ]
        }
      ]
    }
  ];

  const screenHandlers = Object.create(null);

  global.MRASIM_REGISTRY = {
    ROLES,
    BRANCHES,
    WORKSPACES,
    hasPermission,
    normalizeArabic,
    registerScreen(pageId, handlerFn) {
      if (typeof pageId === 'string' && typeof handlerFn === 'function') {
        screenHandlers[pageId] = handlerFn;
      }
    },
    getScreenHandler(pageId) {
      return screenHandlers[pageId] || null;
    },
    listMountedScreens() {
      return Object.keys(screenHandlers);
    }
  };
})(window);
