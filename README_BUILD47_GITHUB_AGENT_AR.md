# MRASIM ERP — Build 47 (Modular SQL) — دليل التسليم لوكيل GitHub

## 1. الهدف ونطاق الترقية
هذه الحزمة تمثّل الترقية الرسمية من **Build 46** (`release/mrasim-attachment-final`, Commit `5509c4d65bddb174127dcc218ff0dd174cb6332c`) إلى **Build 47** (`release/mrasim-build47-modular-sql`)، مع الإبقاء التام على كل ملفات المزامنة الحية بين الفروع (`src/sync/` — 108 ملفات PHP) وبوابات العميل والمورد (`src/public/js/portals.js`) وتطبيق سطح المكتب (Tauri) وتطبيق الجوال (Capacitor / Android WebView).

## 2. تعليمات التنفيذ المباشرة لوكيل GitHub
1. **إنشاء فرع جديد مستقل** انطلاقاً من `release/mrasim-attachment-final`:
   ```bash
   git checkout -b release/mrasim-build47-modular-sql
   ```
   > **تنبيه مهم:** لا تعدّل أو تدفع إلى فرع `release/mrasim-attachment-final` لأن حارس الإصدار (`qa/final-ui/attachment_final_release_guard.py`) مقفول على بصمات Build 46.
2. **فك حزمة `MRASIM_Build47_Modular_SQL_Patch.zip`** (أو استبدال الملفات من `MRASIM_Build47_Complete_Source.zip`) والتحقق من بصمات SHA-256 المطابقة لملف `BUILD47_MANIFEST.json`.
3. **تشغيل اختبارات PHP و SQLite و MySQL و Node.js** عبر مسار العمل الجديد `.github/workflows/build47-modular-sql-qa.yml`.
4. **تشغيل مسارات بناء Windows (Tauri / Inno Setup) و Android (Capacitor / APK)** على الفرع الجديد `release/mrasim-build47-modular-sql` والتحقق من:
   - تنفيذ `src/database/sqlite.sql` و `src/database/mysql.sql` (23 جدولاً).
   - فتح معالج التهيئة الأولية الجديد (`src/public/setup/index.html` — Desktop v3.0) ← تسجيل الدخول (`index.php#/login`) ← لوحة الإدارة الموديولار (`src/public/modular.php` — 49 شاشة).
   - عمل شريط التنقل السفلي والقائمة الجانبية على شاشات الجوال (`<= 960px`) وبوابات العميل/المورد دون أخطاء CSP أو Console.

## 3. ملخص التعديلات المعمارية في Build 47
- **قاعدة البيانات (23 جدولاً — SQLite + MySQL بتطابق كامل):**
  - الاحتفاظ بجميع الجداول الـ 21 الأساسية مع 3 توسعات غير كاسرة: `org_units.runtime_policy`، أعمدة CRM في `users` (`customer_type`, `company_name`, `loyalty_tier`, `crm_notes`)، و `financial_operations.staff_user_id`.
  - إضافة جدولين فقط: `complaints` (t22) و `sync_conflicts` (t23).
  - تضمين سكربتي ترقية للقواعد القائمة: `src/database/migrations/build47_upgrade_sqlite.sql` و `build47_upgrade_mysql.sql`.
- **الطبقة الخلفية (PHP SQL Bridge):**
  - إضافة `src/app/ModularBridge.php` وربط 4 مسارات في `src/public/api.php` (`modular-health`, `modular-db`, `modular-sync`, `modular-maintenance`) بفرض المصادقة و CSRF وعزل العملات (`YER / SAR / USD`).
- **الواجهات الموديولار (35 وحدة / 49 شاشة) + الجوال:**
  - دمج كامل في `src/public/modular/` ونقطة الدخول `src/public/modular.php` (متوافقة 100% مع CSP `script-src 'self'` وبخطوط `cairo-ar.woff2` المحلية بدون أي اتصال خارجي).
  - إضافة شريط تنقل سفلي وقائمة جانبية RTL للجوال (`mrasim-mobile-nav.css` / `mrasim-mobile-nav.js`).
- **مسار البدء الموحد:**
  - ترقية `src/public/setup/index.html` بمعالج التهيئة المعتمد **Desktop v3.0** مع فصل السكربت في `src/public/js/setup-wizard-v3.js` والاحتفاظ بالنسخة الكلاسيكية في `src/public/setup/classic-setup.html`.
