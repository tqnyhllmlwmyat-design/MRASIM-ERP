# تطبيق مراسيم على الهاتف والكمبيوتر

## التثبيت مباشرة من المتصفح

افتح مراسيم على رابط HTTPS. على Android والكمبيوتر استخدم أمر تثبيت التطبيق في المتصفح. على iPhone افتحه في Safari واختر «إضافة إلى الشاشة الرئيسية» من قائمة المشاركة.

يفتح التطبيق المثبّت واجهة مراسيم نفسها. تحفظ الواجهة مسودات الحساب في المتصفح بعد تسجيل الدخول وتزامنها عندما يعود الاتصال وتكون النافذة مفتوحة. تتطلب العمليات المعتمدة اتصالًا بخادم مراسيم.

## الكمبيوتر بقاعدة SQLite محلية

يشغّل برنامج Tauri واجهة مراسيم المشتركة وخادم FrankenPHP على عنوان الجهاز المحلّي. تحفظ نسخة التجربة بياناتها في `demo-data`، وتحفظ النسخة الفعلية بياناتها في `data` ضمن مجلد البيانات المحلي للتطبيق `org.mrasim.desktop`.

يتطلب بناء المثبّت Node.js وRust ومتطلبات Tauri الخاصة بالنظام، وملف FrankenPHP المتوافق مع نظام التشغيل والمعمارية. يحتاج وقت التشغيل إلى PHP 8.2 أو أحدث مع امتدادات `pdo_sqlite` و`mbstring` و`fileinfo` و`zlib` ودعم التشفير. في Windows، مرّر مجلد FrankenPHP كاملًا إذا احتاج إلى مكتبات تشغيل بجانب الملف التنفيذي.

```sh
cd native/desktop
npm install
npm run prepare:runtime -- /absolute/path/to/frankenphp
npm run icons
MRASIM_DESKTOP_DEMO=1 npm run build
```

في PowerShell اضبط `$env:MRASIM_DESKTOP_DEMO = '1'` قبل أمر البناء، ومرّر مسار FrankenPHP المطلق بصيغة Windows. ينتج البناء حزم نظام التشغيل المضيف داخل `src-tauri/target/release/bundle/`. عند فتح حزمة التجربة أول مرة ينشئ المثبّت قاعدة البيانات التجريبية محليًا.

لبناء النسخة الفعلية احذف متغير `MRASIM_DESKTOP_DEMO` من بيئة البناء. جهّز حساب المالك وقاعدة البيانات في مجلد `data` باستخدام `bin/install.php` الموضح في دليل التشغيل قبل أول فتح. يمكن تنفيذ أمر التهيئة بـ `frankenphp php-cli` بدل أمر `php`. تصل الواجهة المحلية إلى بيانات الجهاز نفسه، وتستخدم نسخة الويب سحابة المنشأة عند نشرها.

- [متطلبات Tauri للأنظمة المدعومة](https://v2.tauri.app/start/prerequisites/)
- [توزيعات FrankenPHP](https://frankenphp.dev/docs/)

## معاينة Android وiOS باستخدام Capacitor

يفتح مشروع المعاينة واجهة مراسيم المنشورة على عنوان HTTPS موثوق. يتطلب بناء Android أدوات Android Studio، ويتطلب بناء iOS جهاز macOS وXcode. اضبط `MRASIM_PREVIEW_URL` على رابط مراسيم ثم نفّذ الأمر الخاص بالنظام المستهدف.

```sh
cd native/mobile
npm install
export MRASIM_PREVIEW_URL=https://your-domain.example/mrasim/
npm run android
npx cap open android
```

على macOS استخدم `npm run ios`. أضف اسم نطاق مراسيم إلى قائمة `WKAppBoundDomains` في `ios/App/App/Info.plist` ثم نفّذ `npx cap sync ios` و`npx cap open ios`.

هذا الإعداد مخصص لمعاينة التكامل. يتطلب توزيع الحزم عبر المتاجر إعداد بناء إصدار مخصص وتوقيعه واختباره على الأجهزة المستهدفة. يعمل تثبيت المتصفح مباشرة على نسخة الويب.

- [إعداد Capacitor](https://capacitorjs.com/docs/v8/config)
