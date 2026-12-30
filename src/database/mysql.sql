-- =============================================================================
-- MRASIM ADMINISTRATIVE SYSTEM | MySQL 8.4 / InnoDB
-- Source: MRASIM_Database_Specification_AR.md (Design v1.0; 21 real tables).
-- Purpose: executable physical schema and accurate ERD/UML Class structure.
-- Important: this is NOT the previous 42-table marketplace schema.
-- All IDs are BINARY(16) UUID bytes produced by a trusted application service.
-- UUID_TO_BIN(UUID(),1) is one possible convention, but use one convention only.
-- NO sample identities, fictitious columns, unapproved money balances or workflow data.
-- 01 Create all tables; 02 Add indexes and circular/recursive FKs afterwards.
-- DDL constrains rows and links, but not permissions, money posting, approval workflows.
-- Documented foreign keys are added with ALTER TABLE (including reciprocal links).
-- This script targets a NEW empty schema; use backup/migration for existing data.
-- =============================================================================
SET NAMES utf8mb4;
SET time_zone = '+00:00';
CREATE DATABASE IF NOT EXISTS `mrasim_admin` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE `mrasim_admin`;

-- -----------------------------------------------------------------------------
-- T01 | org_units | المنشآت والفروع
-- -----------------------------------------------------------------------------
CREATE TABLE `org_units` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'هوية الجذر الذي يملك الوحدة.',
  `parent_id` BINARY(16) NULL COMMENT 'الأب داخل المنشأة نفسها.',
  `unit_kind` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ORG أو BRANCH.',
  `unit_code` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'الرمز الإداري الثابت بعد إصدار المعاملات.',
  `display_name` VARCHAR(180) NOT NULL COMMENT 'اسم المنشأة أو الفرع.',
  `legal_name` VARCHAR(200) NULL COMMENT 'اسم الجذر كما يظهر في العقود، مع بيانات الفرع المستعملة في العرض عند الحاجة.',
  `public_slug` VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'اسم رابط الجذر العام.',
  `public_listing` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0. الإذن بنشر صفحة الجذر أو محتويات الفرع بحسب نوع الوحدة.',
  `state` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ACTIVE / RESTRICTED / ARCHIVED.',
  `timezone_name` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'منطقة IANA. لازمة للجذر، ويمكن أن يرثها الفرع.',
  `default_currency` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'وحدة العرض والاقتراح. لازمة للجذر ويمكن أن يرثها الفرع.' CHECK (`default_currency` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `public_contact` JSON NULL COMMENT 'display_phone وdisplay_email وaddress_text وmap_url، حسب ما تعتمد الإدارة نشره.',
  `hold_minutes` SMALLINT UNSIGNED NULL COMMENT 'مدة احتفاظ موجبة. قيمة الجذر لازمة. فراغ الفرع يعني الوراثة.',
  `booking_policy` JSON NULL COMMENT 'version وmin_notice_minutes وmax_future_days وdeposit_mode وdeposit_value وdeposit_currency للشرط الثابت وconfirm_with_contract.',
  `approval_policy` JSON NULL COMMENT 'version ومصفوفة decision_kind/threshold/currency/steps/separate_maker/step_up. نطاق الوراثة أقرب سياسة سارية.',
  `currency_policy` JSON NULL COMMENT 'version وخريطة العملة إلى precision وrounding_mode. تسجل على الجذر.',
  `runtime_policy` JSON NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t01_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t01_02` (`org_id`, `unit_code`),
  UNIQUE KEY `uq_t01_03` (`public_slug`),
  KEY `ix_t01_01` (`org_id`, `parent_id`, `state`),
  CONSTRAINT `ck_t01_01` CHECK (`public_listing` IN (0,1)),
  CONSTRAINT `ck_t01_02` CHECK (`unit_kind` IN ('ORG', 'BRANCH')),
  CONSTRAINT `ck_t01_03` CHECK (`state` IN ('ACTIVE', 'RESTRICTED', 'ARCHIVED')),
  CONSTRAINT `ck_t01_04` CHECK ((`unit_kind` = 'ORG' AND `org_id` = `id` AND `parent_id` IS NULL AND `timezone_name` IS NOT NULL AND `default_currency` IS NOT NULL AND `hold_minutes` IS NOT NULL) OR (`unit_kind` = 'BRANCH' AND `parent_id` IS NOT NULL AND `org_id` <> `id`)),
  CONSTRAINT `ck_t01_05` CHECK (`hold_minutes` IS NULL OR `hold_minutes` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='المنشآت والفروع';

-- -----------------------------------------------------------------------------
-- T02 | users | حساب الأشخاص
-- -----------------------------------------------------------------------------
CREATE TABLE `users` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `display_name` VARCHAR(160) NOT NULL COMMENT 'اسم المستخدم.',
  `email_normalized` VARCHAR(254) NULL COMMENT 'بريد الدخول الموحّد وفق سياسة الهوية.',
  `email_verified_at` DATETIME(6) NULL COMMENT 'تحقق البريد الحالي.',
  `phone_e164` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'هاتف بهيئة E.164 عندما يُستخدم.',
  `phone_verified_at` DATETIME(6) NULL COMMENT 'تحقق الهاتف الحالي.',
  `state` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'INVITED / ACTIVE / SUSPENDED / ARCHIVED.',
  `locale` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'ar' COMMENT 'اللغة المفضلة، افتراضيًا ar.',
  `auth_epoch` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'يبدأ من 1. قيمة زائدة لإبطال الجلسات السابقة عند تغيير أمني مؤثر.',
  `notification_preferences` JSON NULL COMMENT 'version وقنوات الاشتراك الاختياري حسب الغرض، مع تاريخ الموافقة.',
  `customer_type` VARCHAR(32) NOT NULL DEFAULT 'INDIVIDUAL',
  `company_name` VARCHAR(160) NULL,
  `loyalty_tier` VARCHAR(32) NOT NULL DEFAULT 'STANDARD',
  `crm_notes` TEXT NULL,
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t02_01` (`email_normalized`),
  UNIQUE KEY `uq_t02_02` (`phone_e164`),
  KEY `ix_t02_01` (`state`, `created_at`, `id`),
  CONSTRAINT `ck_t02_01` CHECK (`state` IN ('INVITED', 'ACTIVE', 'SUSPENDED', 'ARCHIVED')),
  CONSTRAINT `ck_t02_02` CHECK (`auth_epoch` >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='حساب الأشخاص';

-- -----------------------------------------------------------------------------
-- T03 | auth_records | وسائل المصادقة والأجهزة والجلسات
-- -----------------------------------------------------------------------------
CREATE TABLE `auth_records` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `user_id` BINARY(16) NULL COMMENT 'مالك الوسيلة، ويجوز خلوه لتحدي دخول مؤقت قبل اكتشاف الهوية.',
  `parent_id` BINARY(16) NULL COMMENT 'جهاز الجلسة، أو العامل الأم لرموز الاستعادة عند الحاجة.',
  `credential_kind` VARCHAR(28) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'PASSWORD / FEDERATED / PASSKEY / TOTP / RECOVERY_CODE / DEVICE / SESSION / EMAIL_VERIFY / PHONE_OTP / PASSWORD_RESET / WEBAUTHN_CHALLENGE / OIDC_STATE.',
  `issuer_key` VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'نطاق الوسيلة مثل LOCAL أو معرف مزوّد موثوق.',
  `selector_digest` BINARY(32) NULL COMMENT 'بصمة الآلية/المعرّف الخارجي أو مفتاح البحث العشوائي بحسب نوع السجل.',
  `secret_digest` VARBINARY(512) NULL COMMENT 'تجزئة كلمة المرور أو بصمة سر تحقق مؤقت حسب النوع.',
  `secret_ciphertext` BLOB NULL COMMENT 'مادة سرية مشفّرة عند الحاجة مثل سر TOTP.',
  `secret_key_version` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'الإصدار اللازم لفك التشفير أو للتحقق بالبصمة الممفتحة.',
  `state` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ACTIVE / CONSUMED / REVOKED / EXPIRED.',
  `expires_at` DATETIME(6) NULL COMMENT 'آخر وقت صالح، إلزامي للجلسات والتحديات ذات العمر المحدد.',
  `used_at` DATETIME(6) NULL COMMENT 'الاستعمال الأحادي، أو آخر استعمال موثق لعامل دائم.',
  `revoked_at` DATETIME(6) NULL COMMENT 'وقت الإبطال إذا أُلغي.',
  `attempt_count` SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0 للتحديات التي تقبل محاولات.',
  `auth_epoch_at_issue` INT UNSIGNED NULL COMMENT 'نسخة auth_epoch وقت إصدار جلسة.',
  `public_metadata` JSON NULL COMMENT 'بيانات خاصة بنوع الوسيلة، مثل اسم الجهاز، أو مفتاح WebAuthn العام ومعرّفه وخوارزميته وعدّاده ونطاقه، أو مرجع سياق التحدي.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t03_01` (`user_id`, `id`),
  UNIQUE KEY `uq_t03_02` (`credential_kind`, `issuer_key`, `selector_digest`),
  KEY `ix_t03_01` (`user_id`, `credential_kind`, `state`, `expires_at`),
  KEY `ix_t03_02` (`state`, `expires_at`, `id`),
  KEY `ix_t03_fk02` (`user_id`, `parent_id`),
  CONSTRAINT `ck_t03_01` CHECK (`credential_kind` IN ('PASSWORD', 'FEDERATED', 'PASSKEY', 'TOTP', 'RECOVERY_CODE', 'DEVICE', 'SESSION', 'EMAIL_VERIFY', 'PHONE_OTP', 'PASSWORD_RESET', 'WEBAUTHN_CHALLENGE', 'OIDC_STATE')),
  CONSTRAINT `ck_t03_02` CHECK (`state` IN ('ACTIVE', 'CONSUMED', 'REVOKED', 'EXPIRED')),
  CONSTRAINT `ck_t03_03` CHECK (`parent_id` IS NULL OR `user_id` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='وسائل المصادقة والأجهزة والجلسات';

-- -----------------------------------------------------------------------------
-- T04 | roles | الأدوار والوظائف
-- -----------------------------------------------------------------------------
CREATE TABLE `roles` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'جذر المنشأة.',
  `role_code` VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'رمز الدور المستقر داخل المنشأة.',
  `label` VARCHAR(120) NOT NULL COMMENT 'مسماه في الواجهة.',
  `audience` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'STAFF / SUPPLIER.',
  `scope_allowed` VARCHAR(14) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'UNIT_ONLY / WITH_SUBTREE.',
  `unit_kind_allowed` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ORG / BRANCH / BOTH.',
  `seat_limit` SMALLINT UNSIGNED NULL COMMENT '1 أو 2 أو حد موجب آخر. الفراغ يعني عددًا مفتوحًا.',
  `state` VARCHAR(14) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ACTIVE / DISABLED / ARCHIVED.',
  `is_protected` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0. يحمي أدوار استمرارية الإدارة من فقد أذوناتها اللازمة.',
  `description` VARCHAR(500) NULL COMMENT 'مجال الدور والمسؤولية.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t04_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t04_02` (`org_id`, `id`, `audience`),
  UNIQUE KEY `uq_t04_03` (`org_id`, `role_code`),
  KEY `ix_t04_01` (`org_id`, `audience`, `state`),
  CONSTRAINT `ck_t04_01` CHECK (`is_protected` IN (0,1)),
  CONSTRAINT `ck_t04_02` CHECK (`audience` IN ('STAFF', 'SUPPLIER')),
  CONSTRAINT `ck_t04_03` CHECK (`scope_allowed` IN ('UNIT_ONLY', 'WITH_SUBTREE')),
  CONSTRAINT `ck_t04_04` CHECK (`unit_kind_allowed` IN ('ORG', 'BRANCH', 'BOTH')),
  CONSTRAINT `ck_t04_05` CHECK (`state` IN ('ACTIVE', 'DISABLED', 'ARCHIVED')),
  CONSTRAINT `ck_t04_06` CHECK (`seat_limit` IS NULL OR `seat_limit` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='الأدوار والوظائف';

-- -----------------------------------------------------------------------------
-- T05 | role_permissions | أذونات الدور
-- -----------------------------------------------------------------------------
CREATE TABLE `role_permissions` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة.',
  `role_id` BINARY(16) NOT NULL COMMENT 'الدور داخلها.',
  `permission_code` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'رمز إذن من سجل الأذونات في القسم 5.',
  `state` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ENABLED / REVOKED.',
  `reason_code` VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'سبب تغيير الإذن.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t05_01` (`org_id`, `role_id`, `permission_code`),
  KEY `ix_t05_01` (`org_id`, `permission_code`, `state`, `role_id`),
  CONSTRAINT `ck_t05_01` CHECK (`state` IN ('ENABLED', 'REVOKED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='أذونات الدور';

-- -----------------------------------------------------------------------------
-- T06 | role_grants | الإسنادات والتفويض
-- -----------------------------------------------------------------------------
CREATE TABLE `role_grants` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'وحدة انطلاق الإسناد.',
  `user_id` BINARY(16) NOT NULL COMMENT 'الشخص المعيّن.',
  `role_id` BINARY(16) NOT NULL COMMENT 'الدور الممنوح.',
  `audience` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'STAFF / SUPPLIER، يطابق جمهور الدور.',
  `supplier_id` BINARY(16) NULL COMMENT 'إلزامي للمورد وممتنع للموظف.',
  `scope_mode` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'UNIT / SUBTREE.',
  `seat_no` SMALLINT UNSIGNED NULL COMMENT 'رقم المقعد عندما يكون الدور محدود العدد.',
  `valid_from` DATETIME(6) NOT NULL COMMENT 'بداية التفويض.',
  `valid_to` DATETIME(6) NULL COMMENT 'نهاية التفويض الحصرية.',
  `state` VARCHAR(14) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'PENDING / ACTIVE / REVOKED.',
  `parent_grant_id` BINARY(16) NULL COMMENT 'مصدر التفويض عند تسلسله من إسناد آخر.',
  `reason` VARCHAR(500) NULL COMMENT 'سبب الإسناد أو إيقافه وآخر قرار عمل.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t06_01` (`org_id`, `id`),
  KEY `ix_t06_01` (`org_id`, `user_id`, `audience`, `state`, `valid_from`, `valid_to`),
  KEY `ix_t06_02` (`org_id`, `role_id`, `supplier_id`, `state`, `seat_no`, `valid_from`),
  KEY `ix_t06_03` (`org_id`, `unit_id`, `role_id`, `state`),
  KEY `ix_t06_04` (`org_id`, `supplier_id`, `state`, `unit_id`),
  KEY `ix_t06_fk02` (`user_id`),
  KEY `ix_t06_fk03` (`org_id`, `role_id`, `audience`),
  KEY `ix_t06_fk05` (`org_id`, `parent_grant_id`),
  CONSTRAINT `ck_t06_01` CHECK (`audience` IN ('STAFF', 'SUPPLIER')),
  CONSTRAINT `ck_t06_02` CHECK (`scope_mode` IN ('UNIT', 'SUBTREE')),
  CONSTRAINT `ck_t06_03` CHECK (`state` IN ('PENDING', 'ACTIVE', 'REVOKED')),
  CONSTRAINT `ck_t06_04` CHECK (`valid_to` IS NULL OR `valid_to` > `valid_from`),
  CONSTRAINT `ck_t06_05` CHECK ((`audience` = 'SUPPLIER' AND `supplier_id` IS NOT NULL) OR (`audience` = 'STAFF' AND `supplier_id` IS NULL)),
  CONSTRAINT `ck_t06_06` CHECK (`seat_no` IS NULL OR `seat_no` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='الإسنادات والتفويض';

-- -----------------------------------------------------------------------------
-- T07 | suppliers | ملفات الموردين والمتعهدين
-- -----------------------------------------------------------------------------
CREATE TABLE `suppliers` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة المتعاملة مع المورد.',
  `managing_unit_id` BINARY(16) NOT NULL COMMENT 'الوحدة المسؤولة عن إدارة الملف.',
  `supplier_code` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'مرجع المورد داخل المنشأة.',
  `supplier_name` VARCHAR(180) NOT NULL COMMENT 'اسم المورد أو المتعهد.',
  `service_tags` JSON NOT NULL COMMENT 'مصفوفة مميزة من FOOD / EQUIPMENT / EVENT_CONTRACTOR / PHOTOGRAPHY وما يعتمد لاحقًا من أكواد.',
  `state` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'DRAFT / ACTIVE / SUSPENDED / ARCHIVED.',
  `business_contact` JSON NULL COMMENT 'اسم جهة الاتصال المهنية ووسيلة الاتصال المعتمدة بصيغة محمية.',
  `terms_summary` VARCHAR(1000) NULL COMMENT 'ملخص شروط التوريد السارية للأوامر الجديدة.',
  `beneficiary_ref` VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مرجع بيانات الصرف في مخزن الأسرار أو رمز المستفيد لدى مزود معتمد.',
  `beneficiary_mask` VARCHAR(80) NULL COMMENT 'بيان مقنّع يمكن عرضه للمخول.',
  `beneficiary_version` INT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0 قبل توثيق مستفيد. يزيد مع كل تغيير معتمد.',
  `beneficiary_verified_at` DATETIME(6) NULL COMMENT 'وقت اعتماد المستفيد الحالي.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t07_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t07_02` (`org_id`, `supplier_code`),
  KEY `ix_t07_01` (`org_id`, `managing_unit_id`, `state`, `supplier_name`),
  CONSTRAINT `ck_t07_01` CHECK (`state` IN ('DRAFT', 'ACTIVE', 'SUSPENDED', 'ARCHIVED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='ملفات الموردين والمتعهدين';

-- -----------------------------------------------------------------------------
-- T08 | catalog_items | القاعات والموارد والخدمات
-- -----------------------------------------------------------------------------
CREATE TABLE `catalog_items` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'الفرع المشغّل.',
  `parent_id` BINARY(16) NULL COMMENT 'المورد الأعلى عند وجود مكوّن تابع.',
  `item_kind` VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'HALL / HALL_SECTION / EXCLUSIVE_ASSET / SERVICE / AMENITY.',
  `item_code` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'رمز العنصر داخل الفرع.',
  `name` VARCHAR(180) NOT NULL COMMENT 'اسم القاعة أو المورد أو الخدمة.',
  `state` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'DRAFT / ACTIVE / INACTIVE / ARCHIVED.',
  `is_public` TINYINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0. إذن عرض العنصر في رابط المنشأة.',
  `published_at` DATETIME(6) NULL COMMENT 'وقت اعتماد النشر الحالي.',
  `capacity` INT UNSIGNED NULL COMMENT 'سعة موجبة للقاعة أو الجناح.',
  `location_label` VARCHAR(255) NULL COMMENT 'موضع المورد أو وصف الوصول المسموح.',
  `description` TEXT NULL COMMENT 'الوصف والمواصفات.',
  `service_hours` JSON NULL COMMENT 'version وساعات أسبوعية محلية، واستثناءات الإتاحة تمثلها T10.',
  `setup_minutes` SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0. مدة التجهيز التي تدخل في حجز المورد.',
  `cleanup_minutes` SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0. مدة التنظيف التي تدخل في حجز المورد.',
  `base_price` DECIMAL(20,4) NULL COMMENT 'السعر الاقتراحي الثابت قبل إصدار عرض ملزم.',
  `currency_code` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'عملة سعر الأساس.' CHECK (`currency_code` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `price_unit` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'FIXED / HOUR / ITEM، عند وجود سعر.',
  `price_rules` JSON NULL COMMENT 'version وقائمة فترات ومواسم مع priority وeffective_window وunit_price وcurrency، مع أولوية حاسمة عند التداخل.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t08_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t08_02` (`org_id`, `unit_id`, `id`),
  UNIQUE KEY `uq_t08_03` (`org_id`, `unit_id`, `item_code`),
  KEY `ix_t08_01` (`org_id`, `unit_id`, `parent_id`, `id`),
  KEY `ix_t08_02` (`org_id`, `unit_id`, `is_public`, `state`, `item_kind`),
  CONSTRAINT `ck_t08_01` CHECK (`is_public` IN (0,1)),
  CONSTRAINT `ck_t08_02` CHECK (`item_kind` IN ('HALL', 'HALL_SECTION', 'EXCLUSIVE_ASSET', 'SERVICE', 'AMENITY')),
  CONSTRAINT `ck_t08_03` CHECK (`state` IN ('DRAFT', 'ACTIVE', 'INACTIVE', 'ARCHIVED')),
  CONSTRAINT `ck_t08_04` CHECK (`price_unit` IN ('FIXED', 'HOUR', 'ITEM')),
  CONSTRAINT `ck_t08_05` CHECK (`capacity` IS NULL OR `capacity` > 0),
  CONSTRAINT `ck_t08_06` CHECK (`base_price` IS NULL OR `base_price` >= 0),
  CONSTRAINT `ck_t08_07` CHECK (`base_price` IS NULL OR (`currency_code` IS NOT NULL AND `price_unit` IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='القاعات والموارد والخدمات';

-- -----------------------------------------------------------------------------
-- T09 | bookings | طلب الحجز والمناسبة
-- -----------------------------------------------------------------------------
CREATE TABLE `bookings` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة المسؤولة عن المعاملة.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'الفرع المالك للطلب والعقد والتقارير المالية للحجز.',
  `booking_ref` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'مرجع ثابت يستمر طوال دورة الطلب.',
  `customer_user_id` BINARY(16) NULL COMMENT 'صاحب الطلب في حساب العميل بعد تحقق الربط.',
  `guest_contact_encrypted` BLOB NULL COMMENT 'بيانات اتصال محمية للطلب الحضوري أو الهاتفي عند الحاجة.',
  `owner_user_id` BINARY(16) NULL COMMENT 'الموظف المكلف بمتابعة الطلب.',
  `source_channel` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'WEB / DESK / PHONE / LOCAL_SYNC.',
  `source_origin` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'قناة العمل ميدانيًا عند إدخال مسودة مزامنة عبر LOCAL_SYNC.',
  `event_type` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'رمز نوع المناسبة حسب كتالوج النظام.',
  `expected_guests` INT UNSIGNED NULL COMMENT 'تقدير الحضور عند توفره، موجب في الطلب المؤهل.',
  `event_start_at` DATETIME(6) NULL COMMENT 'وقت الاستخدام المطلوب أولًا ثم الوقت المثبت بعد التأكيد.',
  `event_end_at` DATETIME(6) NULL COMMENT 'نهاية استخدام المناسبة من دون حزام التجهيز والتنظيف.',
  `display_timezone` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'منطقة عرض التوقيت المثبتة وقت التسجيل.',
  `state` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'DRAFT / UNDER_REVIEW / AWAITING_ALTERNATIVE / ON_HOLD / CONFIRMED / IN_PROGRESS / CLOSED / CANCELLED / UNAVAILABLE.',
  `note` TEXT NULL COMMENT 'احتياجات العميل والملاحظات المسموح بها.',
  `policy_version` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'إصدار سياسة الحجز المثبت عند أول احتفاظ.',
  `policy_snapshot` JSON NULL COMMENT 'القواعد المختارة عند تثبيت الشروط، وتشمل فرع السياسة ومدّة الاحتفاظ ومصدر السعر وشروط العقد والعربون وقاعدة التجديد.',
  `deposit_required` DECIMAL(20,4) NULL COMMENT 'حد العربون المطلوب في مرحلة التثبيت، وصفر إن لم يُشترط.',
  `deposit_currency` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'عملة العربون وفق الوثائق المعتمدة.' CHECK (`deposit_currency` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `submitted_at` DATETIME(6) NULL COMMENT 'إرسال الطلب للمراجعة أول مرة.',
  `first_reviewed_at` DATETIME(6) NULL COMMENT 'بداية أول مراجعة فعلية.',
  `qualified_at` DATETIME(6) NULL COMMENT 'أول اكتمال لمعايير أهلية القياس.',
  `confirmed_at` DATETIME(6) NULL COMMENT 'أول تأكيد مركزي ناجح.',
  `started_at` DATETIME(6) NULL COMMENT 'بدء تنفيذ المناسبة.',
  `closed_at` DATETIME(6) NULL COMMENT 'إقفال المناسبة.',
  `cancelled_at` DATETIME(6) NULL COMMENT 'وقت الإلغاء.',
  `outcome_code` VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'سبب التعذر أو الإلغاء أو الاستثناء المعتمد.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t09_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t09_02` (`org_id`, `booking_ref`),
  KEY `ix_t09_01` (`org_id`, `unit_id`, `state`, `event_start_at`, `id`),
  KEY `ix_t09_02` (`customer_user_id`, `org_id`, `submitted_at`, `id`),
  KEY `ix_t09_03` (`org_id`, `unit_id`, `submitted_at`, `source_channel`),
  KEY `ix_t09_fk03` (`owner_user_id`),
  CONSTRAINT `ck_t09_01` CHECK (`source_channel` IN ('WEB', 'DESK', 'PHONE', 'LOCAL_SYNC')),
  CONSTRAINT `ck_t09_02` CHECK (`state` IN ('DRAFT', 'UNDER_REVIEW', 'AWAITING_ALTERNATIVE', 'ON_HOLD', 'CONFIRMED', 'IN_PROGRESS', 'CLOSED', 'CANCELLED', 'UNAVAILABLE')),
  CONSTRAINT `ck_t09_03` CHECK (`event_start_at` IS NULL OR `event_end_at` IS NULL OR `event_end_at` > `event_start_at`),
  CONSTRAINT `ck_t09_04` CHECK (`expected_guests` IS NULL OR `expected_guests` > 0),
  CONSTRAINT `ck_t09_05` CHECK (`deposit_required` IS NULL OR `deposit_required` >= 0),
  CONSTRAINT `ck_t09_06` CHECK (`deposit_required` IS NULL OR `deposit_currency` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='طلب الحجز والمناسبة';

-- -----------------------------------------------------------------------------
-- T10 | calendar_blocks | الفترات والتخصيصات
-- -----------------------------------------------------------------------------
CREATE TABLE `calendar_blocks` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'فرع المورد المخصص.',
  `resource_id` BINARY(16) NOT NULL COMMENT 'المورد الحصري الذي يختبر عليه التداخل.',
  `booking_id` BINARY(16) NULL COMMENT 'الحجز. خالٍ للحظر التشغيلي فقط.',
  `allocation_group_id` BINARY(16) NOT NULL COMMENT 'مجموعة الموارد التي تُعتمد وتُغيّر كوحدة واحدة.',
  `block_kind` VARCHAR(18) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'REQUEST / ALTERNATIVE / MOVE_OFFER / HOLD / CONFIRMED / BLACKOUT.',
  `state` VARCHAR(14) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ACTIVE / RELEASED / EXPIRED / REPLACED.',
  `use_from` DATETIME(6) NOT NULL COMMENT 'بداية الاستخدام الفعلية للمورد.',
  `use_to` DATETIME(6) NOT NULL COMMENT 'نهاية الاستخدام.',
  `busy_from` DATETIME(6) NOT NULL COMMENT 'بداية فترة إشغال المورد، وتشمل التجهيز المعتمد.',
  `busy_to` DATETIME(6) NOT NULL COMMENT 'نهاية الإشغال، وتشمل التنظيف المعتمد.',
  `expires_at` DATETIME(6) NULL COMMENT 'إلزامي للاحتفاظ والعروض ذات المهلة.',
  `capacity_used` INT UNSIGNED NULL COMMENT 'عدد الحضور المخصص للمورد عند تطبيق السعة.',
  `released_at` DATETIME(6) NULL COMMENT 'وقت الإنهاء.',
  `reason_code` VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'سبب الحظر أو التحرير أو الاستبدال.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t10_01` (`org_id`, `allocation_group_id`, `resource_id`),
  KEY `ix_t10_01` (`org_id`, `resource_id`, `state`, `block_kind`, `busy_from`, `busy_to`),
  KEY `ix_t10_02` (`org_id`, `booking_id`, `allocation_group_id`, `block_kind`, `state`),
  KEY `ix_t10_03` (`block_kind`, `state`, `expires_at`, `org_id`, `id`),
  KEY `ix_t10_04` (`org_id`, `unit_id`, `busy_from`, `state`),
  KEY `ix_t10_fk01` (`org_id`, `unit_id`, `resource_id`),
  CONSTRAINT `ck_t10_01` CHECK (`block_kind` IN ('REQUEST', 'ALTERNATIVE', 'MOVE_OFFER', 'HOLD', 'CONFIRMED', 'BLACKOUT')),
  CONSTRAINT `ck_t10_02` CHECK (`state` IN ('ACTIVE', 'RELEASED', 'EXPIRED', 'REPLACED')),
  CONSTRAINT `ck_t10_03` CHECK (`use_to` > `use_from`),
  CONSTRAINT `ck_t10_04` CHECK (`busy_to` > `busy_from`),
  CONSTRAINT `ck_t10_05` CHECK (`busy_from` <= `use_from` AND `use_to` <= `busy_to`),
  CONSTRAINT `ck_t10_06` CHECK (`capacity_used` IS NULL OR `capacity_used` > 0),
  CONSTRAINT `ck_t10_07` CHECK (`block_kind` <> 'HOLD' OR `expires_at` IS NOT NULL),
  CONSTRAINT `ck_t10_08` CHECK (`block_kind` <> 'BLACKOUT' OR `booking_id` IS NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='الفترات والتخصيصات';

-- -----------------------------------------------------------------------------
-- T11 | documents | المعاملات المرقمة وإصداراتها
-- -----------------------------------------------------------------------------
CREATE TABLE `documents` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'مصدر الإصدار.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'الفرع الذي يصدر الوثيقة.',
  `booking_id` BINARY(16) NULL COMMENT 'الحجز. مطلوب لوثائق الحجز والتكليف الخاص به.',
  `doc_kind` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'BOOKING_ACK / QUOTE / CONTRACT / INVOICE / CREDIT_NOTE / PAYMENT_RECEIPT / DEPOSIT_RECEIPT / REFUND_VOUCHER / SUPPLIER_VOUCHER / EXPENSE_VOUCHER / CASH_STATEMENT.',
  `series_id` BINARY(16) NOT NULL COMMENT 'سلسلة إصدارات الوثيقة المنطقية.',
  `revision_no` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'يبدأ من 1.',
  `previous_doc_id` BINARY(16) NULL COMMENT 'الإصدار السابق في السلسلة نفسها.',
  `related_doc_id` BINARY(16) NULL COMMENT 'مصدر الإصدار، مثل فاتورة الإشعار أو عرض العقد.',
  `operation_id` BINARY(16) NULL COMMENT 'الحركة المالية المثبتة التي يثبتها السند.',
  `statement_account_id` BINARY(16) NULL COMMENT 'الصندوق المستهدف في CASH_STATEMENT.',
  `statement_from` DATETIME(6) NULL COMMENT 'بداية فترة كشف الصندوق.',
  `statement_to` DATETIME(6) NULL COMMENT 'نهاية الفترة الحصرية.',
  `issuer_year` SMALLINT UNSIGNED NULL COMMENT 'سنة الترقيم المحلية وفق السياسة.',
  `number_seq` INT UNSIGNED NULL COMMENT 'الرقم التسلسلي داخل فرع ونوع وسنة.',
  `document_no` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'رقم مقروء ثابت بعد الإصدار.',
  `state` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'DRAFT / ISSUED / SUPERSEDED / VOIDED.',
  `currency_code` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'عملة الوثيقة ذات القيم، متطابقة مع بنودها.' CHECK (`currency_code` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `total_amount` DECIMAL(20,4) NULL COMMENT 'مجموع البنود المعتمدة أو قيمة الحركة المقصودة.',
  `issued_at` DATETIME(6) NULL COMMENT 'وقت التثبيت والإصدار.',
  `due_at` DATETIME(6) NULL COMMENT 'استحقاق الفاتورة أو انتهاء عرض السعر.',
  `template_version` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'إصدار نموذج الوثيقة للمحتوى النهائي.',
  `content_digest` BINARY(32) NULL COMMENT 'بصمة المحتوى المعتمد، بما يشمل البنود بالترتيب.',
  `party_snapshot` JSON NULL COMMENT 'version، أسماء الأطراف المصرح بها، وعناوين الإصدار، ووصف شروطه وصيغ قبوله عند الحاجة.',
  `terms_snapshot` JSON NULL COMMENT 'version، أحكام العربون والإلغاء والعقد والعملة والتقريب. لكشف الصندوق يتضمن الرصيد النظري والمعدود والفرق ومراجع المعالجة.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t11_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t11_02` (`org_id`, `series_id`, `revision_no`),
  UNIQUE KEY `uq_t11_03` (`org_id`, `unit_id`, `doc_kind`, `issuer_year`, `number_seq`),
  UNIQUE KEY `uq_t11_04` (`org_id`, `document_no`),
  UNIQUE KEY `uq_t11_05` (`org_id`, `operation_id`),
  KEY `ix_t11_01` (`org_id`, `booking_id`, `doc_kind`, `state`, `issued_at`),
  KEY `ix_t11_02` (`org_id`, `unit_id`, `doc_kind`, `state`, `issued_at`),
  KEY `ix_t11_03` (`org_id`, `statement_account_id`, `statement_from`, `statement_to`),
  KEY `ix_t11_fk03` (`org_id`, `previous_doc_id`),
  KEY `ix_t11_fk04` (`org_id`, `related_doc_id`),
  CONSTRAINT `ck_t11_01` CHECK (`doc_kind` IN ('BOOKING_ACK', 'QUOTE', 'CONTRACT', 'INVOICE', 'CREDIT_NOTE', 'PAYMENT_RECEIPT', 'DEPOSIT_RECEIPT', 'REFUND_VOUCHER', 'SUPPLIER_VOUCHER', 'EXPENSE_VOUCHER', 'CASH_STATEMENT', 'STAFF_ADVANCE_VOUCHER', 'STAFF_SETTLEMENT_VOUCHER', 'JOURNAL_VOUCHER')),
  CONSTRAINT `ck_t11_02` CHECK (`state` IN ('DRAFT', 'ISSUED', 'SUPERSEDED', 'VOIDED')),
  CONSTRAINT `ck_t11_03` CHECK (`revision_no` > 0),
  CONSTRAINT `ck_t11_04` CHECK (`number_seq` IS NULL OR `number_seq` > 0),
  CONSTRAINT `ck_t11_05` CHECK (`statement_from` IS NULL OR `statement_to` IS NULL OR `statement_to` > `statement_from`),
  CONSTRAINT `ck_t11_06` CHECK (`total_amount` IS NULL OR `total_amount` >= 0),
  CONSTRAINT `ck_t11_07` CHECK (`state` <> 'ISSUED' OR (`document_no` IS NOT NULL AND `issued_at` IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='المعاملات المرقمة وإصداراتها';

-- -----------------------------------------------------------------------------
-- T12 | document_lines | بنود الوثائق
-- -----------------------------------------------------------------------------
CREATE TABLE `document_lines` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'منشأة الإصدار.',
  `document_id` BINARY(16) NOT NULL COMMENT 'الوثيقة المالكة.',
  `source_line_id` BINARY(16) NULL COMMENT 'بند المصدر الذي سبق اعتماده.',
  `item_id` BINARY(16) NULL COMMENT 'مرجع عنصر الكتالوج وقت التسعير.',
  `line_no` SMALLINT UNSIGNED NOT NULL COMMENT 'ترتيب البند، موجب.',
  `line_kind` VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'HALL_RENT / SERVICE / DAMAGE / FEE / OTHER_ALLOWED.',
  `description_snapshot` VARCHAR(500) NOT NULL COMMENT 'وصف تجاري مثبت.',
  `unit_code` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'وحدة مثل HOUR أو ITEM أو SERVICE.',
  `quantity` DECIMAL(14,3) NOT NULL COMMENT 'كمية موجبة.',
  `unit_price` DECIMAL(20,4) NOT NULL COMMENT 'قيمة الوحدة، صفر أو أكبر.',
  `discount_amount` DECIMAL(20,4) NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0. الخصم المعتمد على البند.',
  `additional_amount` DECIMAL(20,4) NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0. رسم بند مصرّح به ومبيّن في الوصف.',
  `net_amount` DECIMAL(20,4) NOT NULL COMMENT 'القيمة المقرّبة المثبتة عند إصدار الوثيقة.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t12_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t12_02` (`org_id`, `document_id`, `line_no`),
  KEY `ix_t12_01` (`org_id`, `source_line_id`),
  KEY `ix_t12_02` (`org_id`, `item_id`),
  CONSTRAINT `ck_t12_01` CHECK (`line_kind` IN ('HALL_RENT', 'SERVICE', 'DAMAGE', 'FEE', 'OTHER_ALLOWED')),
  CONSTRAINT `ck_t12_02` CHECK (`line_no` > 0),
  CONSTRAINT `ck_t12_03` CHECK (`quantity` > 0),
  CONSTRAINT `ck_t12_04` CHECK (`unit_price` >= 0),
  CONSTRAINT `ck_t12_05` CHECK (`discount_amount` >= 0),
  CONSTRAINT `ck_t12_06` CHECK (`additional_amount` >= 0),
  CONSTRAINT `ck_t12_07` CHECK (`discount_amount` <= `quantity` * `unit_price`),
  CONSTRAINT `ck_t12_08` CHECK (`net_amount` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='بنود الوثائق';

-- -----------------------------------------------------------------------------
-- T13 | work_orders | العمل الداخلي وتكليفات المورد
-- -----------------------------------------------------------------------------
CREATE TABLE `work_orders` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'الفرع المنفذ.',
  `booking_id` BINARY(16) NOT NULL COMMENT 'الحجز أو المناسبة المالكة.',
  `supplier_id` BINARY(16) NULL COMMENT 'مورد الأمر الخارجي.',
  `assignee_user_id` BINARY(16) NULL COMMENT 'مسؤول التنفيذ أو المتابعة داخل المنشأة.',
  `supersedes_order_id` BINARY(16) NULL COMMENT 'أمر سابق أُعيد الإسناد عنه.',
  `order_no` VARCHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'المرجع الإداري الثابت للعمل.',
  `work_kind` VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'INTERNAL_TASK / SUPPLIER_ORDER / READINESS_CHECK / HANDOVER_CHECK / COMPLAINT.',
  `title` VARCHAR(180) NOT NULL COMMENT 'عنوان العمل.',
  `specification` TEXT NOT NULL COMMENT 'المتطلبات المسموح عرضها للسياق المعني.',
  `task_department` VARCHAR(64) NULL,
  `task_priority` VARCHAR(16) NOT NULL DEFAULT 'NORMAL' CHECK (`task_priority` IN ('NORMAL','HIGH','CRITICAL')),
  `state` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'DRAFT / ISSUED / ACCEPTED / DECLINED / IN_PROGRESS / SUBMITTED / PART_ACCEPTED / DELIVERED / RETURNED / CLOSED / CANCELLED.',
  `currency_code` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'عملة اتفاق المورد إن وجدت.' CHECK (`currency_code` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `advance_limit` DECIMAL(20,4) NULL COMMENT 'حد الدفعة المقدمة بحسب الاتفاق المثبت.',
  `advance_condition` VARCHAR(500) NULL COMMENT 'شرط استحقاق المقدّم عندما يُجاز.',
  `issued_at` DATETIME(6) NULL COMMENT 'وقت الإسناد أو إرسال الأمر.',
  `due_at` DATETIME(6) NOT NULL COMMENT 'آخر موعد متفق عليه للعمل أو الفحص.',
  `response_due_at` DATETIME(6) NULL COMMENT 'مهلة رد المورد.',
  `response_code` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'ACCEPT / DECLINE / PROPOSE، بحسب سياسة الرد.',
  `response_at` DATETIME(6) NULL COMMENT 'وقت الرد.',
  `response_note` VARCHAR(500) NULL COMMENT 'تفاصيل الرد دون تغيير تلقائي للاتفاق.',
  `completed_at` DATETIME(6) NULL COMMENT 'وقت تمام التنفيذ أو اعتماد التسليم التشغيلي.',
  `closed_at` DATETIME(6) NULL COMMENT 'إقفال العمل.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t13_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t13_02` (`org_id`, `order_no`),
  KEY `ix_t13_01` (`org_id`, `booking_id`, `work_kind`, `state`),
  KEY `ix_t13_02` (`org_id`, `unit_id`, `assignee_user_id`, `state`, `due_at`),
  KEY `ix_t13_03` (`org_id`, `supplier_id`, `state`, `due_at`),
  KEY `ix_t13_fk04` (`assignee_user_id`),
  KEY `ix_t13_fk05` (`org_id`, `supersedes_order_id`),
  CONSTRAINT `ck_t13_01` CHECK (`work_kind` IN ('INTERNAL_TASK', 'SUPPLIER_ORDER', 'READINESS_CHECK', 'HANDOVER_CHECK', 'COMPLAINT')),
  CONSTRAINT `ck_t13_02` CHECK (`state` IN ('DRAFT', 'ISSUED', 'ACCEPTED', 'DECLINED', 'IN_PROGRESS', 'SUBMITTED', 'PART_ACCEPTED', 'DELIVERED', 'RETURNED', 'CLOSED', 'CANCELLED')),
  CONSTRAINT `ck_t13_03` CHECK (`response_code` IN ('ACCEPT', 'DECLINE', 'PROPOSE')),
  CONSTRAINT `ck_t13_04` CHECK (`advance_limit` IS NULL OR `advance_limit` >= 0),
  CONSTRAINT `ck_t13_05` CHECK ((`work_kind` = 'SUPPLIER_ORDER' AND `supplier_id` IS NOT NULL) OR (`work_kind` <> 'SUPPLIER_ORDER' AND `supplier_id` IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='العمل الداخلي وتكليفات المورد';

-- -----------------------------------------------------------------------------
-- T14 | work_order_lines | بنود التنفيذ والفحص
-- -----------------------------------------------------------------------------
CREATE TABLE `work_order_lines` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة.',
  `work_order_id` BINARY(16) NOT NULL COMMENT 'أمر العمل.',
  `source_document_line_id` BINARY(16) NULL COMMENT 'بند الاتفاق التجاري المرتبط بالعمل.',
  `line_no` SMALLINT UNSIGNED NOT NULL COMMENT 'ترتيب موجب داخل الأمر.',
  `line_kind` VARCHAR(18) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'MATERIAL / SERVICE / TASK / CHECK_ITEM / DAMAGE.',
  `description` VARCHAR(500) NOT NULL COMMENT 'المواصفات أو نقطة التحقق.',
  `unit_code` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'وحدة كمية أو إجراء.',
  `quantity_ordered` DECIMAL(14,3) NOT NULL COMMENT 'الكمية المطلوبة. القيمة 1 للمهام المفردة وبنود الفحص المفردة.',
  `agreed_unit_cost` DECIMAL(20,4) NULL COMMENT 'سعر التكليف للمورد عند الاتفاق.',
  `is_required` TINYINT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'افتراضيًا 1 لبند يجب حسمه في الجاهزية أو الإقفال.',
  `due_at` DATETIME(6) NULL COMMENT 'موعد خاص بالبند. عند خلوه يُستخدم موعد الأمر.',
  `state` VARCHAR(18) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'OPEN / IN_PROGRESS / SUBMITTED / PART_ACCEPTED / ACCEPTED / RETURNED / CLOSED.',
  `check_result` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'PASS / FAIL / NA عند الفحص المخول.',
  `checked_at` DATETIME(6) NULL COMMENT 'وقت فحص بند داخلي.',
  `note` VARCHAR(700) NULL COMMENT 'ملاحظات التشغيل أو الفحص المسموح بعرضها.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t14_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t14_02` (`org_id`, `work_order_id`, `line_no`),
  KEY `ix_t14_01` (`org_id`, `work_order_id`, `state`, `is_required`),
  KEY `ix_t14_fk02` (`org_id`, `source_document_line_id`),
  CONSTRAINT `ck_t14_01` CHECK (`is_required` IN (0,1)),
  CONSTRAINT `ck_t14_02` CHECK (`line_kind` IN ('MATERIAL', 'SERVICE', 'TASK', 'CHECK_ITEM', 'DAMAGE')),
  CONSTRAINT `ck_t14_03` CHECK (`state` IN ('OPEN', 'IN_PROGRESS', 'SUBMITTED', 'PART_ACCEPTED', 'ACCEPTED', 'RETURNED', 'CLOSED')),
  CONSTRAINT `ck_t14_04` CHECK (`check_result` IN ('PASS', 'FAIL', 'NA')),
  CONSTRAINT `ck_t14_05` CHECK (`line_no` > 0),
  CONSTRAINT `ck_t14_06` CHECK (`quantity_ordered` > 0),
  CONSTRAINT `ck_t14_07` CHECK (`agreed_unit_cost` IS NULL OR `agreed_unit_cost` >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='بنود التنفيذ والفحص';

-- -----------------------------------------------------------------------------
-- T15 | approvals | الموافقات وقرارات الاستلام
-- -----------------------------------------------------------------------------
CREATE TABLE `approvals` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'وحدة قرار الاعتماد.',
  `target_unit_id` BINARY(16) NULL COMMENT 'هدف قرار هرمي في T01.',
  `target_grant_id` BINARY(16) NULL COMMENT 'هدف اعتماد تفويض في T06.',
  `target_supplier_id` BINARY(16) NULL COMMENT 'هدف تغيير مستفيد مورد في T07.',
  `target_booking_id` BINARY(16) NULL COMMENT 'هدف تأكيد ذي اعتماد أو استثناء أو إقفال حجز.',
  `target_document_id` BINARY(16) NULL COMMENT 'هدف قبول عرض أو اعتماد وثيقة أو كشف صندوق.',
  `target_line_id` BINARY(16) NULL COMMENT 'هدف قرار تسليم أو فحص بند تشغيل.',
  `target_operation_id` BINARY(16) NULL COMMENT 'هدف اعتماد قبض أو استرداد أو صرف أو قيد مقيد.',
  `decision_kind` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'UNIT_MOVE / GRANT_APPROVAL / BENEFICIARY_CHANGE / BOOKING_DECISION / QUOTE_ACCEPT / DOCUMENT_APPROVAL / DELIVERY_ACCEPT / CHECK_EXCEPTION / CASH_CLOSE / FINANCIAL_APPROVAL.',
  `chain_id` BINARY(16) NOT NULL COMMENT 'مرجع سلسلة مراحل طلب واحد.',
  `step_no` SMALLINT UNSIGNED NOT NULL COMMENT 'مرتبة الموافقة، موجبة.',
  `attempt_no` SMALLINT UNSIGNED NOT NULL COMMENT 'ترتيب محاولة الخطوة، موجب.',
  `is_final_step` TINYINT UNSIGNED NOT NULL COMMENT 'يدل على آخر أثر ملزم في السلسلة.',
  `target_version` INT UNSIGNED NOT NULL COMMENT 'نسخة الهدف عند طلب الموافقة.',
  `subject_digest` BINARY(32) NOT NULL COMMENT 'بصمة الإجراء والقيم والإثباتات المقصودة بالقرار.',
  `policy_snapshot` JSON NOT NULL COMMENT 'version وdecision kind وsteps وthreshold وcurrency وقاعدة الاستقلال وقوة المصادقة المطلوبة.',
  `request_summary` JSON NULL COMMENT 'البيانات الآمنة التي تلخص الطلب، مثل الأب المقترح أو عرض مقنع للمستفيد أو نتيجة الفحص.',
  `requested_by_user_id` BINARY(16) NULL COMMENT 'صاحب الطلب إن كان شخصًا. عند التكامل يحدد created_actor مصدره.',
  `assigned_reviewer_id` BINARY(16) NULL COMMENT 'مراجع معين عندما يتطلبه مسار الخطوة.',
  `decided_by_user_id` BINARY(16) NULL COMMENT 'هوية المقرر بعد اتخاذ القرار من شخص.',
  `state` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'PENDING / APPROVED / PARTIAL / REJECTED / RETURNED / INVALIDATED.',
  `submitted_quantity` DECIMAL(14,3) NULL COMMENT 'كمية التسليم الواردة إلى الفحص.',
  `accepted_quantity` DECIMAL(14,3) NULL COMMENT 'كمية القبول في القرار النهائي المؤثر.',
  `authorized_amount` DECIMAL(20,4) NULL COMMENT 'مبلغ اعتماد يطابق نسخة المعاملة محل القرار.',
  `currency_code` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'وحدة المبلغ المعتمد.' CHECK (`currency_code` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `evidence_delivered_at` DATETIME(6) NULL COMMENT 'وقت التسليم الموثق بضابط مصدره، مستقل عن وقت المراجعة.',
  `decided_at` DATETIME(6) NULL COMMENT 'وقت اتخاذ القرار.',
  `reason` VARCHAR(700) NULL COMMENT 'ملاحظة القرار أو الرفض أو الإعادة.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t15_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t15_02` (`org_id`, `chain_id`, `step_no`, `attempt_no`),
  KEY `ix_t15_01` (`org_id`, `unit_id`, `state`, `assigned_reviewer_id`, `created_at`),
  KEY `ix_t15_02` (`org_id`, `target_line_id`, `decision_kind`, `is_final_step`, `state`),
  KEY `ix_t15_03` (`org_id`, `target_operation_id`, `decision_kind`, `state`),
  KEY `ix_t15_fk02` (`org_id`, `target_unit_id`),
  KEY `ix_t15_fk03` (`org_id`, `target_grant_id`),
  KEY `ix_t15_fk04` (`org_id`, `target_supplier_id`),
  KEY `ix_t15_fk05` (`org_id`, `target_booking_id`),
  KEY `ix_t15_fk06` (`org_id`, `target_document_id`),
  KEY `ix_t15_fk09` (`requested_by_user_id`),
  KEY `ix_t15_fk10` (`assigned_reviewer_id`),
  KEY `ix_t15_fk11` (`decided_by_user_id`),
  CONSTRAINT `ck_t15_01` CHECK (`is_final_step` IN (0,1)),
  CONSTRAINT `ck_t15_02` CHECK (`decision_kind` IN ('UNIT_MOVE', 'GRANT_APPROVAL', 'BENEFICIARY_CHANGE', 'BOOKING_DECISION', 'QUOTE_ACCEPT', 'DOCUMENT_APPROVAL', 'DELIVERY_ACCEPT', 'CHECK_EXCEPTION', 'CASH_CLOSE', 'FINANCIAL_APPROVAL')),
  CONSTRAINT `ck_t15_03` CHECK (`state` IN ('PENDING', 'APPROVED', 'PARTIAL', 'REJECTED', 'RETURNED', 'INVALIDATED')),
  CONSTRAINT `ck_t15_04` CHECK (`step_no` > 0),
  CONSTRAINT `ck_t15_05` CHECK (`attempt_no` > 0),
  CONSTRAINT `ck_t15_06` CHECK (`target_version` > 0),
  CONSTRAINT `ck_t15_07` CHECK (`submitted_quantity` IS NULL OR `submitted_quantity` > 0),
  CONSTRAINT `ck_t15_08` CHECK (`accepted_quantity` IS NULL OR `accepted_quantity` > 0),
  CONSTRAINT `ck_t15_09` CHECK (`authorized_amount` IS NULL OR `authorized_amount` >= 0),
  CONSTRAINT `ck_t15_10` CHECK (`accepted_quantity` IS NULL OR (`submitted_quantity` IS NOT NULL AND `accepted_quantity` <= `submitted_quantity`)),
  CONSTRAINT `ck_t15_11` CHECK (`authorized_amount` IS NULL OR `currency_code` IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='الموافقات وقرارات الاستلام';

-- -----------------------------------------------------------------------------
-- T16 | financial_accounts | حسابات القيد والقنوات
-- -----------------------------------------------------------------------------
CREATE TABLE `financial_accounts` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة المالكة.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'وحدة الصندوق أو الحساب. حساب الجذر يمكن استخدامه من فروعه وفق التفويض.',
  `account_code` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'رمز الحساب ضمن الوحدة.',
  `account_name` VARCHAR(180) NOT NULL COMMENT 'اسم الحساب الإداري.',
  `account_kind` VARCHAR(28) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'CASH / BANK / GATEWAY_CONNECTION / GATEWAY_CLEARING / RECEIVABLE / PREPAID_REVENUE / REVENUE / CUSTOMER_FUNDS_HELD / DEPOSIT_LIABILITY / DAMAGE_RECOVERY / SUPPLIER_PAYABLE / SUPPLIER_ADVANCE / SUPPLIER_COST / OPERATING_EXPENSE / COLLECTION_FEE / FX_BRIDGE.',
  `state` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'ACTIVE / RECONCILIATION_ONLY / ARCHIVED.',
  `currency_code` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'العملة الواحدة للحساب القابل للقيد. خالٍ لاتصال البوابة.' CHECK (`currency_code` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `connection_id` BINARY(16) NULL COMMENT 'اتصال البوابة الذي يتبع له حساب مقاصتها.',
  `provider_code` VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مزود اتصال البوابة.',
  `provider_environment` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'TEST / LIVE لاتصال البوابة.',
  `provider_account_ref` VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مرجع حساب التاجر لدى المزود لاتصال البوابة.',
  `credentials_ref` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مؤشر الاعتماد في مخزن الأسرار، لاتصال البوابة.',
  `bank_fingerprint` BINARY(32) NULL COMMENT 'بصمة مميزة لحساب الاستقبال البنكي بوحدته، بعد التطبيع.',
  `display_reference` VARCHAR(120) NULL COMMENT 'وصف مقنّع للصندوق أو الحساب.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t16_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t16_02` (`org_id`, `unit_id`, `account_code`),
  UNIQUE KEY `uq_t16_03` (`provider_code`, `provider_environment`, `provider_account_ref`),
  UNIQUE KEY `uq_t16_04` (`org_id`, `bank_fingerprint`, `currency_code`),
  UNIQUE KEY `uq_t16_05` (`org_id`, `unit_id`, `connection_id`, `currency_code`),
  KEY `ix_t16_01` (`org_id`, `unit_id`, `account_kind`, `currency_code`, `state`),
  KEY `ix_t16_fk02` (`org_id`, `connection_id`),
  CONSTRAINT `ck_t16_01` CHECK (`account_kind` IN ('CASH', 'BANK', 'GATEWAY_CONNECTION', 'GATEWAY_CLEARING', 'RECEIVABLE', 'PREPAID_REVENUE', 'REVENUE', 'CUSTOMER_FUNDS_HELD', 'DEPOSIT_LIABILITY', 'DAMAGE_RECOVERY', 'SUPPLIER_PAYABLE', 'SUPPLIER_ADVANCE', 'SUPPLIER_COST', 'OPERATING_EXPENSE', 'COLLECTION_FEE', 'FX_BRIDGE', 'STAFF_ADVANCE', 'OPENING_EQUITY')),
  CONSTRAINT `ck_t16_02` CHECK (`state` IN ('ACTIVE', 'RECONCILIATION_ONLY', 'ARCHIVED')),
  CONSTRAINT `ck_t16_03` CHECK (`provider_environment` IN ('TEST', 'LIVE')),
  CONSTRAINT `ck_t16_04` CHECK ((`account_kind` = 'GATEWAY_CONNECTION' AND `currency_code` IS NULL) OR (`account_kind` <> 'GATEWAY_CONNECTION' AND `currency_code` IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='حسابات القيد والقنوات';

-- -----------------------------------------------------------------------------
-- T17 | financial_operations | محاولات الدفع والحركات المالية
-- -----------------------------------------------------------------------------
CREATE TABLE `financial_operations` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة المالكة للمبالغ والالتزامات.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'وحدة مسؤولية الحركة.',
  `booking_id` BINARY(16) NULL COMMENT 'المناسبة. مطلوب لحركات الحجز والمورد، واختياري لحركة صندوق غير منسوبة.',
  `invoice_id` BINARY(16) NULL COMMENT 'فاتورة الحجز أو مرجعها عند انطباق أثرها.',
  `supplier_id` BINARY(16) NULL COMMENT 'مورد الاستحقاق أو الصرف.',
  `work_line_id` BINARY(16) NULL COMMENT 'بند التنفيذ الذي أسس تكلفة أو مستحقًا.',
  `advance_order_id` BINARY(16) NULL COMMENT 'أمر العمل لصرف مقدّم أو تسويته.',
  `evidence_approval_id` BINARY(16) NULL COMMENT 'موافقة استلام أو دليل قرار أسست الحركة.',
  `source_op_id` BINARY(16) NULL COMMENT 'الحركة الأصلية للاسترداد أو التسوية أو الصرف أو العكس.',
  `advance_source_id` BINARY(16) NULL COMMENT 'عملية SUPPLIER_ADVANCE المستخدمة مع أصل المستحق في ADVANCE_OFFSET.',
  `op_kind` VARCHAR(28) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'INVOICE_ISSUE / CREDIT_ADJUST / REVENUE_RECOGNIZE / CUSTOMER_PAY / APPLY_UNAPPLIED / CUSTOMER_REFUND / DEPOSIT_IN / DEPOSIT_REFUND / DEPOSIT_DEDUCT / SUPPLIER_ACCRUAL / SUPPLIER_ADVANCE / ADVANCE_OFFSET / SUPPLIER_PAYOUT / DIRECT_EXPENSE / COLLECTION_FEE / INTERNAL_TRANSFER / REVERSAL.',
  `state` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'DRAFT / PENDING_VERIFICATION / REQUIRES_REVIEW / VERIFIED / AWAITING_APPROVAL / APPROVED / EXECUTION_PENDING / POSTED / FAILED / REJECTED / CANCELLED.',
  `operation_key` VARCHAR(112) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'مفتاح طلب موثوق ثابت طوال معالجته.',
  `channel` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'CASH / BANK / GATEWAY / INTERNAL.',
  `channel_account_id` BINARY(16) NULL COMMENT 'الصندوق أو الحساب البنكي أو اتصال البوابة المعرّف لمرجع العملية.',
  `fund_account_id` BINARY(16) NULL COMMENT 'حساب حركة الأموال الفعلية بالعملة الأصلية.',
  `counter_fund_account_id` BINARY(16) NULL COMMENT 'الحساب المقابل للمال في تحويل داخلي أو عملية تتطلب وجهة محددة.',
  `reference_namespace` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'نطاق المرجع لدى المزود أو القناة.',
  `external_reference` VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مرجع الحركة كما تحقق منه النظام بعد التطبيع. ليس معرّف إشعار المزود.',
  `reversal_of_unique` BINARY(16) GENERATED ALWAYS AS (CASE WHEN `op_kind` = 'REVERSAL' THEN `source_op_id` ELSE NULL END) STORED COMMENT 'قيمة مشتقة تساوي source_op_id في REVERSAL وإلا NULL.',
  `effect_bucket` VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'RECEIVABLE / UNAPPLIED / DEPOSIT وغيرها حسب تعريف نوع الحركة.',
  `payment_purpose` VARCHAR(18) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'BOOKING_ADVANCE / INSTALLMENT / FULL / SECURITY ومقابلها حسب القناة.',
  `source_amount` DECIMAL(20,4) NOT NULL COMMENT 'المبلغ الأصلي المتحقق منه.',
  `source_currency` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'وحدة مبلغ المصدر.' CHECK (`source_currency` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `settlement_amount` DECIMAL(20,4) NOT NULL COMMENT 'القيمة التي تُسوّى أو تطبق بالعملة المقصودة.',
  `settlement_currency` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'عملة التسوية مثل عملة الفاتورة.' CHECK (`settlement_currency` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `fx_rate` DECIMAL(24,12) NULL COMMENT 'وحدات عملة التسوية لكل وحدة من المصدر.',
  `fx_effective_at` DATETIME(6) NULL COMMENT 'وقت السعر المثبت.',
  `fx_source` VARCHAR(80) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مرجع مصدر السعر أو وثيقة اعتماده.',
  `rounding_version` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'نسخة سياسة الدقة والتقريب.',
  `beneficiary_version` INT UNSIGNED NULL COMMENT 'نسخة المستفيد المعتمدة عند صرف المورد.',
  `beneficiary_mask` VARCHAR(80) NULL COMMENT 'لقطة مقنعة للمستفيد، بحسب الجمهور المخول.',
  `beneficiary_snapshot_ref` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مرجع محمي وغير قابل للاستبدال لنسخة بيانات التوجيه المعتمدة في هذه الحركة.',
  `executed_by_user_id` BINARY(16) NULL COMMENT 'منفذ حركة يدوية. يعرّف التدقيق منفذ الحركة المؤتمتة.',
  `staff_user_id` BINARY(16) NULL,
  `verified_at` DATETIME(6) NULL COMMENT 'وقت تحقق المطابقة.',
  `executed_at` DATETIME(6) NULL COMMENT 'وقت التنفيذ الموثق في القناة.',
  `posted_at` DATETIME(6) NULL COMMENT 'وقت تثبيت أسطر القيد.',
  `next_reconcile_at` DATETIME(6) NULL COMMENT 'موعد مراجعة العملية غير المحسومة مع المزود.',
  `receipt_metadata` JSON NULL COMMENT 'بيانات تسجيل القبض والمطابقة الداخلية.',
  `result_code` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'رمز النتيجة أو سبب الانتظار أو الرفض.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t17_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t17_02` (`org_id`, `operation_key`),
  UNIQUE KEY `uq_t17_03` (`org_id`, `channel_account_id`, `reference_namespace`, `external_reference`),
  UNIQUE KEY `uq_t17_04` (`org_id`, `reversal_of_unique`),
  UNIQUE KEY `uq_t17_05` (`org_id`, `evidence_approval_id`, `op_kind`),
  KEY `ix_t17_01` (`org_id`, `invoice_id`, `state`, `posted_at`),
  KEY `ix_t17_02` (`org_id`, `booking_id`, `op_kind`, `state`, `posted_at`),
  KEY `ix_t17_03` (`org_id`, `supplier_id`, `op_kind`, `state`, `posted_at`),
  KEY `ix_t17_04` (`org_id`, `source_op_id`, `op_kind`, `state`),
  KEY `ix_t17_05` (`org_id`, `advance_source_id`, `op_kind`, `state`),
  KEY `ix_t17_06` (`state`, `next_reconcile_at`, `id`),
  KEY `ix_t17_07` (`org_id`, `unit_id`, `posted_at`, `op_kind`),
  KEY `ix_t17_fk05` (`org_id`, `work_line_id`),
  KEY `ix_t17_fk06` (`org_id`, `advance_order_id`),
  KEY `ix_t17_fk11` (`org_id`, `fund_account_id`),
  KEY `ix_t17_fk12` (`org_id`, `counter_fund_account_id`),
  KEY `ix_t17_fk13` (`executed_by_user_id`),
  CONSTRAINT `ck_t17_01` CHECK (`op_kind` IN ('INVOICE_ISSUE', 'CREDIT_ADJUST', 'REVENUE_RECOGNIZE', 'CUSTOMER_PAY', 'APPLY_UNAPPLIED', 'CUSTOMER_REFUND', 'DEPOSIT_IN', 'DEPOSIT_REFUND', 'DEPOSIT_DEDUCT', 'SUPPLIER_ACCRUAL', 'SUPPLIER_ADVANCE', 'ADVANCE_OFFSET', 'SUPPLIER_PAYOUT', 'DIRECT_EXPENSE', 'COLLECTION_FEE', 'INTERNAL_TRANSFER', 'REVERSAL', 'STAFF_ADVANCE', 'STAFF_SETTLEMENT', 'MANUAL_ADJUST', 'OPENING_BALANCE')),
  CONSTRAINT `ck_t17_02` CHECK (`state` IN ('DRAFT', 'PENDING_VERIFICATION', 'REQUIRES_REVIEW', 'VERIFIED', 'AWAITING_APPROVAL', 'APPROVED', 'EXECUTION_PENDING', 'POSTED', 'FAILED', 'REJECTED', 'CANCELLED')),
  CONSTRAINT `ck_t17_03` CHECK (`channel` IN ('CASH', 'BANK', 'GATEWAY', 'INTERNAL')),
  CONSTRAINT `ck_t17_04` CHECK (`source_amount` > 0),
  CONSTRAINT `ck_t17_05` CHECK (`settlement_amount` > 0),
  CONSTRAINT `ck_t17_06` CHECK (`fx_rate` IS NULL OR `fx_rate` > 0),
  CONSTRAINT `ck_t17_07` CHECK ((`source_currency` = `settlement_currency` AND `source_amount` = `settlement_amount`) OR (`source_currency` <> `settlement_currency` AND `fx_rate` IS NOT NULL AND `fx_effective_at` IS NOT NULL AND `fx_source` IS NOT NULL)),
  CONSTRAINT `ck_t17_08` CHECK (`op_kind` <> 'ADVANCE_OFFSET' OR (`source_op_id` IS NOT NULL AND `advance_source_id` IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='محاولات الدفع والحركات المالية';

-- -----------------------------------------------------------------------------
-- T18 | ledger_entries | القيود المالية المثبتة
-- -----------------------------------------------------------------------------
CREATE TABLE `ledger_entries` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة.',
  `operation_id` BINARY(16) NOT NULL COMMENT 'الحركة التي أُنشئت أسطرها معًا.',
  `account_id` BINARY(16) NOT NULL COMMENT 'حساب القيد.',
  `line_no` SMALLINT UNSIGNED NOT NULL COMMENT 'ترتيب سطر القيد.',
  `direction` VARCHAR(6) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'DEBIT أو CREDIT.',
  `currency_code` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'عملة حساب القيد.' CHECK (`currency_code` IN ('YER-OLD','YER-NEW','SAR','USD')),
  `amount` DECIMAL(20,4) NOT NULL COMMENT 'قيمة موجبة في اتجاه السطر.',
  `description` VARCHAR(240) NULL COMMENT 'وصف مبني على نوع القيد ومرجعه، دون بيانات دفع حساسة.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t18_01` (`org_id`, `operation_id`, `line_no`),
  KEY `ix_t18_01` (`org_id`, `account_id`, `created_at`, `id`),
  CONSTRAINT `ck_t18_01` CHECK (`direction` IN ('DEBIT', 'CREDIT')),
  CONSTRAINT `ck_t18_02` CHECK (`line_no` > 0),
  CONSTRAINT `ck_t18_03` CHECK (`amount` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='القيود المالية المثبتة';

-- -----------------------------------------------------------------------------
-- T19 | attachments | المرفقات والأدلة
-- -----------------------------------------------------------------------------
CREATE TABLE `attachments` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'منشأة الملف.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'الوحدة الناظمة لتفويض الملف.',
  `target_item_id` BINARY(16) NULL COMMENT 'عنصر القاعة أو الخدمة.',
  `target_booking_id` BINARY(16) NULL COMMENT 'سجل الحجز.',
  `target_document_id` BINARY(16) NULL COMMENT 'وثيقة معتمدة أو مسودة.',
  `target_work_order_id` BINARY(16) NULL COMMENT 'أمر عمل.',
  `target_work_line_id` BINARY(16) NULL COMMENT 'بند تنفيذ أو فحص.',
  `target_approval_id` BINARY(16) NULL COMMENT 'طلب اعتماد أو إثبات تسليم.',
  `target_operation_id` BINARY(16) NULL COMMENT 'حركة مالية أو محاولة تحقق.',
  `supersedes_file_id` BINARY(16) NULL COMMENT 'ملف سابق استُبدل مع الاحتفاظ بتاريخه.',
  `file_purpose` VARCHAR(28) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'HALL_MEDIA / CUSTOMER_DOCUMENT / SIGNED_CONTRACT / PAYMENT_PROOF / DELIVERY_PROOF / HANDOVER_PROOF / DAMAGE_PROOF / SETTLEMENT_PROOF / COMPLAINT_PROOF.',
  `access_class` VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'STAFF_ONLY / CUSTOMER_VISIBLE / SUPPLIER_VISIBLE / PUBLIC_ASSET.',
  `storage_key` VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'معرف كائن داخلي مولّد.',
  `original_name` VARCHAR(255) NOT NULL COMMENT 'اسم تنزيل منقح.',
  `verified_mime` VARCHAR(100) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'نوع محتوى تحقق منه الخادم.',
  `size_bytes` BIGINT UNSIGNED NULL COMMENT 'حجم مثبت بعد استكمال الرفع.',
  `sha256_digest` BINARY(32) NULL COMMENT 'بصمة الملف المرفوع.',
  `encryption_key_ref` VARCHAR(120) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مؤشر حماية المحتوى عند تطبيق التشفير على مستوى الملف.',
  `state` VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'UPLOADING / PENDING_SCAN / CLEAN / REJECTED / ARCHIVED.',
  `scan_at` DATETIME(6) NULL COMMENT 'وقت نتيجة الفحص.',
  `state_reason` VARCHAR(48) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'رمز قرار قبول الملف أو رفضه أو أرشفته.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t19_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t19_02` (`storage_key`),
  KEY `ix_t19_01` (`org_id`, `unit_id`, `file_purpose`, `state`, `created_at`),
  KEY `ix_t19_02` (`state`, `created_at`, `id`),
  KEY `ix_t19_fk02` (`org_id`, `target_item_id`),
  KEY `ix_t19_fk03` (`org_id`, `target_booking_id`),
  KEY `ix_t19_fk04` (`org_id`, `target_document_id`),
  KEY `ix_t19_fk05` (`org_id`, `target_work_order_id`),
  KEY `ix_t19_fk06` (`org_id`, `target_work_line_id`),
  KEY `ix_t19_fk07` (`org_id`, `target_approval_id`),
  KEY `ix_t19_fk08` (`org_id`, `target_operation_id`),
  KEY `ix_t19_fk09` (`org_id`, `supersedes_file_id`),
  CONSTRAINT `ck_t19_01` CHECK (`file_purpose` IN ('HALL_MEDIA', 'CUSTOMER_DOCUMENT', 'SIGNED_CONTRACT', 'PAYMENT_PROOF', 'DELIVERY_PROOF', 'HANDOVER_PROOF', 'DAMAGE_PROOF', 'SETTLEMENT_PROOF', 'COMPLAINT_PROOF')),
  CONSTRAINT `ck_t19_02` CHECK (`access_class` IN ('STAFF_ONLY', 'CUSTOMER_VISIBLE', 'SUPPLIER_VISIBLE', 'PUBLIC_ASSET')),
  CONSTRAINT `ck_t19_03` CHECK (`state` IN ('UPLOADING', 'PENDING_SCAN', 'CLEAN', 'REJECTED', 'ARCHIVED')),
  CONSTRAINT `ck_t19_04` CHECK (`size_bytes` IS NULL OR `size_bytes` >= 0),
  CONSTRAINT `ck_t19_05` CHECK (`state` <> 'CLEAN' OR (`sha256_digest` IS NOT NULL AND `verified_mime` IS NOT NULL AND `size_bytes` IS NOT NULL AND `scan_at` IS NOT NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='المرفقات والأدلة';

-- -----------------------------------------------------------------------------
-- T20 | notifications | سجل الإشعارات والإرسال
-- -----------------------------------------------------------------------------
CREATE TABLE `notifications` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NOT NULL COMMENT 'المنشأة مصدر الإشعار الإداري أو التشغيلي.',
  `unit_id` BINARY(16) NOT NULL COMMENT 'نطاق الحدث المعني.',
  `origin_event_id` BINARY(16) NOT NULL COMMENT 'الحدث الذي أنشأ الإشعار في T21.',
  `recipient_user_id` BINARY(16) NULL COMMENT 'حساب المستلم.',
  `recipient_contact_ref` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مؤشر محمي لاتصال عميل مسجل حضوريًا أو هاتفيًا حيث تسمح السياسة.',
  `audience` VARCHAR(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'STAFF / CUSTOMER / SUPPLIER.',
  `channel` VARCHAR(16) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'APP / EMAIL / SMS / WHATSAPP / PUSH.',
  `template_key` VARCHAR(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'قالب للسبب والجمهور، مثل BOOKING_CONFIRMED أو SUPPLIER_PAYOUT_CONFIRMED.',
  `template_version` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'إصدار القالب.',
  `template_data` JSON NOT NULL COMMENT 'حقول مسموحة حسب القالب مثل مرجع العمل وملخص حالته.',
  `dedupe_key` BINARY(32) NOT NULL COMMENT 'بصمة ثابتة للحدث والمستلم والقناة والقالب.',
  `state` VARCHAR(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'QUEUED / SENDING / SENT / DELIVERED / FAILED / DELIVERY_UNKNOWN / CANCELLED.',
  `attempt_count` SMALLINT UNSIGNED NOT NULL DEFAULT 0 COMMENT 'افتراضيًا 0.',
  `max_attempts` SMALLINT UNSIGNED NOT NULL COMMENT 'السقف المقرر في سياسة القناة.',
  `next_attempt_at` DATETIME(6) NULL COMMENT 'موعد المحاولة التالية.',
  `lease_until` DATETIME(6) NULL COMMENT 'وقت انتهاء حجز عامل التنفيذ للسجل.',
  `lease_key` BINARY(16) NULL COMMENT 'قيمة تمنع عاملًا قديمًا من تثبيت نتيجة حجز استُبدل.',
  `provider_key` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'معرف اتصال إرسال الإشعار.',
  `provider_message_id` VARCHAR(160) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مرجع رسالة المزود.',
  `sent_at` DATETIME(6) NULL COMMENT 'وقت قبول القناة للإرسال.',
  `delivered_at` DATETIME(6) NULL COMMENT 'وقت تأكيد التسليم إن ورد.',
  `read_at` DATETIME(6) NULL COMMENT 'وقت القراءة الموثقة للإشعار داخل الحساب.',
  `last_error_code` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'آخر سبب منقح لفشل الإرسال.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'آخر وقت تحديث UTC',
  `updated_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل آخر تحديث موثوق',
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1 COMMENT 'نسخة الصف للتزامن المتفائل',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t20_01` (`dedupe_key`),
  UNIQUE KEY `uq_t20_02` (`provider_key`, `provider_message_id`),
  KEY `ix_t20_01` (`state`, `next_attempt_at`, `lease_until`, `id`),
  KEY `ix_t20_02` (`recipient_user_id`, `org_id`, `read_at`, `created_at`),
  KEY `ix_t20_03` (`org_id`, `unit_id`, `created_at`, `state`),
  KEY `ix_t20_04` (`org_id`, `origin_event_id`),
  CONSTRAINT `ck_t20_01` CHECK (`audience` IN ('STAFF', 'CUSTOMER', 'SUPPLIER')),
  CONSTRAINT `ck_t20_02` CHECK (`channel` IN ('APP', 'EMAIL', 'SMS', 'WHATSAPP', 'PUSH')),
  CONSTRAINT `ck_t20_03` CHECK (`state` IN ('QUEUED', 'SENDING', 'SENT', 'DELIVERED', 'FAILED', 'DELIVERY_UNKNOWN', 'CANCELLED')),
  CONSTRAINT `ck_t20_04` CHECK ((`recipient_user_id` IS NOT NULL) <> (`recipient_contact_ref` IS NOT NULL)),
  CONSTRAINT `ck_t20_05` CHECK (`channel` <> 'APP' OR `recipient_user_id` IS NOT NULL),
  CONSTRAINT `ck_t20_06` CHECK (`audience` <> 'SUPPLIER' OR `recipient_user_id` IS NOT NULL),
  CONSTRAINT `ck_t20_07` CHECK (`attempt_count` <= `max_attempts`),
  CONSTRAINT `ck_t20_08` CHECK (`max_attempts` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='سجل الإشعارات والإرسال';

-- -----------------------------------------------------------------------------
-- T21 | audit_events | تاريخ الصفوف والأحداث الحساسة
-- -----------------------------------------------------------------------------
CREATE TABLE `audit_events` (
  `id` BINARY(16) NOT NULL COMMENT 'Primary key; application-issued UUID bytes',
  `org_id` BINARY(16) NULL COMMENT 'المنشأة التي يخصها الأثر. NULL للأحداث العامة للهوية أو صيانة المنصة.',
  `unit_id` BINARY(16) NULL COMMENT 'وحدة السياق إذا وجدت. يجب أن يوافق جذرها org_id عند وجوده.',
  `event_kind` VARCHAR(24) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'INSERT / UPDATE / ARCHIVE / PURGE / DOMAIN_ACTION / SENSITIVE_READ / DOWNLOAD / EXPORT / AUTH_RESULT / ACCESS_DENIED / GATEWAY_EVENT / NOTIFICATION_EVENT / COMMAND_INTAKE / COMMAND_RESULT / MIGRATION_EVENT.',
  `entity_code` VARCHAR(8) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'رمز الجدول الوظيفي من T01 إلى T20 عندما يخص الحدث صفًا.',
  `entity_id` BINARY(16) NULL COMMENT 'معرّف الصف وقت الحدث.',
  `record_version` INT UNSIGNED NULL COMMENT 'النسخة الجديدة في تغييرات الصف. الإدراج يبدأ من 1. مسح احتفاظ موثق يأخذ النسخة التالية.',
  `snapshot_schema_version` VARCHAR(40) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'نسخة قاموس محتوى لقطات هذا الكيان.',
  `before_state` JSON NULL COMMENT 'الصورة السابقة بعد استبعاد الحقول المحمية.',
  `after_state` JSON NULL COMMENT 'الصورة الجديدة بعد التنقية.',
  `changed_fields` JSON NULL COMMENT 'قائمة أسماء الحقول التي تغيرت، مع رمز تغيير محمي عندما يكون المحتوى مستبعدًا.',
  `previous_change_digest` BINARY(32) NULL COMMENT 'بصمة حدث التغيير السابق على الصف نفسه عند وجوده.',
  `event_digest` BINARY(32) NOT NULL COMMENT 'بصمة الحدث وفق الترميز المعياري ونسخة الحقول المسجلة.',
  `effective_context` JSON NULL COMMENT 'الجمهور والدور أو إسناد التفويض ومعرفات مسار الوحدة وقت الحدث، ومصدر الطلب بالحد الأدنى.',
  `trace_id` BINARY(16) NOT NULL COMMENT 'مرجع موحد لسلسلة الإجراء عبر السجلات.',
  `request_id` VARCHAR(112) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'مرجع طلب أعمال أو مزود بعد تنقيته.',
  `dedupe_key` BINARY(32) NULL COMMENT 'مفتاح فريد للأحداث التي يُلزم منع تكرارها.',
  `command_digest` BINARY(32) NULL COMMENT 'بصمة المدخلات المعتمدة لأمر قابل للإعادة دون سر.',
  `result_code` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'النتيجة الوظيفية أو رمز المنع أو نوع رد القناة.',
  `reason_code` VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL COMMENT 'سبب من قائمة منضبطة.',
  `event_details` JSON NULL COMMENT 'بيانات منقحة بحسب الفئة، مثل مرجع الدفعة الخارجية وموعدها وحالتها، أو ملخص نتيجة الأمر.',
  `occurred_at` DATETIME(6) NOT NULL COMMENT 'وقت حدوث الفعل المتحقق منه. created_at وقت إدخاله في السجل.',
  `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT 'توقيت إنشاء الصف UTC',
  `created_actor` VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL COMMENT 'فاعل الإنشاء الموثوق',
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t21_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t21_02` (`entity_code`, `entity_id`, `record_version`),
  UNIQUE KEY `uq_t21_03` (`dedupe_key`),
  KEY `ix_t21_01` (`org_id`, `entity_code`, `entity_id`, `occurred_at`, `id`),
  KEY `ix_t21_02` (`org_id`, `unit_id`, `occurred_at`, `id`),
  KEY `ix_t21_03` (`org_id`, `created_actor`, `occurred_at`, `id`),
  KEY `ix_t21_04` (`trace_id`, `occurred_at`, `id`),
  KEY `ix_t21_05` (`org_id`, `event_kind`, `occurred_at`, `id`),
  CONSTRAINT `ck_t21_01` CHECK (`event_kind` IN ('INSERT', 'UPDATE', 'ARCHIVE', 'PURGE', 'DOMAIN_ACTION', 'SENSITIVE_READ', 'DOWNLOAD', 'EXPORT', 'AUTH_RESULT', 'ACCESS_DENIED', 'GATEWAY_EVENT', 'NOTIFICATION_EVENT', 'COMMAND_INTAKE', 'COMMAND_RESULT', 'MIGRATION_EVENT')),
  CONSTRAINT `ck_t21_02` CHECK (`record_version` IS NULL OR `record_version` > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci COMMENT='تاريخ الصفوف والأحداث الحساسة';

-- =============================================================================
-- 02 | Foreign keys are installed AFTER ALL 21 tables to support circular references.
-- =============================================================================
ALTER TABLE `org_units` ADD CONSTRAINT `fk_t01_01` FOREIGN KEY (`org_id`, `parent_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `auth_records` ADD CONSTRAINT `fk_t03_01` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `auth_records` ADD CONSTRAINT `fk_t03_02` FOREIGN KEY (`user_id`, `parent_id`) REFERENCES `auth_records` (`user_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `roles` ADD CONSTRAINT `fk_t04_01` FOREIGN KEY (`org_id`) REFERENCES `org_units` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `role_permissions` ADD CONSTRAINT `fk_t05_01` FOREIGN KEY (`org_id`, `role_id`) REFERENCES `roles` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `role_grants` ADD CONSTRAINT `fk_t06_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `role_grants` ADD CONSTRAINT `fk_t06_02` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `role_grants` ADD CONSTRAINT `fk_t06_03` FOREIGN KEY (`org_id`, `role_id`, `audience`) REFERENCES `roles` (`org_id`, `id`, `audience`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `role_grants` ADD CONSTRAINT `fk_t06_04` FOREIGN KEY (`org_id`, `supplier_id`) REFERENCES `suppliers` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `role_grants` ADD CONSTRAINT `fk_t06_05` FOREIGN KEY (`org_id`, `parent_grant_id`) REFERENCES `role_grants` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `suppliers` ADD CONSTRAINT `fk_t07_01` FOREIGN KEY (`org_id`, `managing_unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `catalog_items` ADD CONSTRAINT `fk_t08_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `catalog_items` ADD CONSTRAINT `fk_t08_02` FOREIGN KEY (`org_id`, `unit_id`, `parent_id`) REFERENCES `catalog_items` (`org_id`, `unit_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `bookings` ADD CONSTRAINT `fk_t09_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `bookings` ADD CONSTRAINT `fk_t09_02` FOREIGN KEY (`customer_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `bookings` ADD CONSTRAINT `fk_t09_03` FOREIGN KEY (`owner_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `calendar_blocks` ADD CONSTRAINT `fk_t10_01` FOREIGN KEY (`org_id`, `unit_id`, `resource_id`) REFERENCES `catalog_items` (`org_id`, `unit_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `calendar_blocks` ADD CONSTRAINT `fk_t10_02` FOREIGN KEY (`org_id`, `booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `documents` ADD CONSTRAINT `fk_t11_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `documents` ADD CONSTRAINT `fk_t11_02` FOREIGN KEY (`org_id`, `booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `documents` ADD CONSTRAINT `fk_t11_03` FOREIGN KEY (`org_id`, `previous_doc_id`) REFERENCES `documents` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `documents` ADD CONSTRAINT `fk_t11_04` FOREIGN KEY (`org_id`, `related_doc_id`) REFERENCES `documents` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `documents` ADD CONSTRAINT `fk_t11_05` FOREIGN KEY (`org_id`, `operation_id`) REFERENCES `financial_operations` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `documents` ADD CONSTRAINT `fk_t11_06` FOREIGN KEY (`org_id`, `statement_account_id`) REFERENCES `financial_accounts` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `document_lines` ADD CONSTRAINT `fk_t12_01` FOREIGN KEY (`org_id`, `document_id`) REFERENCES `documents` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `document_lines` ADD CONSTRAINT `fk_t12_02` FOREIGN KEY (`org_id`, `source_line_id`) REFERENCES `document_lines` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `document_lines` ADD CONSTRAINT `fk_t12_03` FOREIGN KEY (`org_id`, `item_id`) REFERENCES `catalog_items` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `work_orders` ADD CONSTRAINT `fk_t13_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `work_orders` ADD CONSTRAINT `fk_t13_02` FOREIGN KEY (`org_id`, `booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `work_orders` ADD CONSTRAINT `fk_t13_03` FOREIGN KEY (`org_id`, `supplier_id`) REFERENCES `suppliers` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `work_orders` ADD CONSTRAINT `fk_t13_04` FOREIGN KEY (`assignee_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `work_orders` ADD CONSTRAINT `fk_t13_05` FOREIGN KEY (`org_id`, `supersedes_order_id`) REFERENCES `work_orders` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `work_order_lines` ADD CONSTRAINT `fk_t14_01` FOREIGN KEY (`org_id`, `work_order_id`) REFERENCES `work_orders` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `work_order_lines` ADD CONSTRAINT `fk_t14_02` FOREIGN KEY (`org_id`, `source_document_line_id`) REFERENCES `document_lines` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_02` FOREIGN KEY (`org_id`, `target_unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_03` FOREIGN KEY (`org_id`, `target_grant_id`) REFERENCES `role_grants` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_04` FOREIGN KEY (`org_id`, `target_supplier_id`) REFERENCES `suppliers` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_05` FOREIGN KEY (`org_id`, `target_booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_06` FOREIGN KEY (`org_id`, `target_document_id`) REFERENCES `documents` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_07` FOREIGN KEY (`org_id`, `target_line_id`) REFERENCES `work_order_lines` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_08` FOREIGN KEY (`org_id`, `target_operation_id`) REFERENCES `financial_operations` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_09` FOREIGN KEY (`requested_by_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_10` FOREIGN KEY (`assigned_reviewer_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `approvals` ADD CONSTRAINT `fk_t15_11` FOREIGN KEY (`decided_by_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_accounts` ADD CONSTRAINT `fk_t16_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_accounts` ADD CONSTRAINT `fk_t16_02` FOREIGN KEY (`org_id`, `connection_id`) REFERENCES `financial_accounts` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_02` FOREIGN KEY (`org_id`, `booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_03` FOREIGN KEY (`org_id`, `invoice_id`) REFERENCES `documents` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_04` FOREIGN KEY (`org_id`, `supplier_id`) REFERENCES `suppliers` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_05` FOREIGN KEY (`org_id`, `work_line_id`) REFERENCES `work_order_lines` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_06` FOREIGN KEY (`org_id`, `advance_order_id`) REFERENCES `work_orders` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_07` FOREIGN KEY (`org_id`, `evidence_approval_id`) REFERENCES `approvals` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_08` FOREIGN KEY (`org_id`, `source_op_id`) REFERENCES `financial_operations` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_09` FOREIGN KEY (`org_id`, `advance_source_id`) REFERENCES `financial_operations` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_10` FOREIGN KEY (`org_id`, `channel_account_id`) REFERENCES `financial_accounts` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_11` FOREIGN KEY (`org_id`, `fund_account_id`) REFERENCES `financial_accounts` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_12` FOREIGN KEY (`org_id`, `counter_fund_account_id`) REFERENCES `financial_accounts` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_13` FOREIGN KEY (`executed_by_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `ledger_entries` ADD CONSTRAINT `fk_t18_01` FOREIGN KEY (`org_id`, `operation_id`) REFERENCES `financial_operations` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `ledger_entries` ADD CONSTRAINT `fk_t18_02` FOREIGN KEY (`org_id`, `account_id`) REFERENCES `financial_accounts` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_02` FOREIGN KEY (`org_id`, `target_item_id`) REFERENCES `catalog_items` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_03` FOREIGN KEY (`org_id`, `target_booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_04` FOREIGN KEY (`org_id`, `target_document_id`) REFERENCES `documents` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_05` FOREIGN KEY (`org_id`, `target_work_order_id`) REFERENCES `work_orders` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_06` FOREIGN KEY (`org_id`, `target_work_line_id`) REFERENCES `work_order_lines` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_07` FOREIGN KEY (`org_id`, `target_approval_id`) REFERENCES `approvals` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_08` FOREIGN KEY (`org_id`, `target_operation_id`) REFERENCES `financial_operations` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `attachments` ADD CONSTRAINT `fk_t19_09` FOREIGN KEY (`org_id`, `supersedes_file_id`) REFERENCES `attachments` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `notifications` ADD CONSTRAINT `fk_t20_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `notifications` ADD CONSTRAINT `fk_t20_02` FOREIGN KEY (`org_id`, `origin_event_id`) REFERENCES `audit_events` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `notifications` ADD CONSTRAINT `fk_t20_03` FOREIGN KEY (`recipient_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;

-- =============================================================================
-- END OF DDL | Tables: 23 | FK constraints: 81
-- Any grants, ledger posting, tree validation, approval and audit triggers need
-- separate secured transactional implementation under contracts P01-P31.
-- =============================================================================

-- =============================================================================
-- BUILD 47 MODULAR SQL EXTENSIONS (t22: complaints, t23: sync_conflicts)
-- =============================================================================

CREATE TABLE `complaints` (
  `id` BINARY(16) NOT NULL,
  `org_id` BINARY(16) NOT NULL,
  `unit_id` BINARY(16) NOT NULL,
  `booking_id` BINARY(16) NULL,
  `customer_user_id` BINARY(16) NULL,
  `assigned_user_id` BINARY(16) NULL,
  `complaint_no` VARCHAR(64) NOT NULL,
  `category` VARCHAR(64) NOT NULL DEFAULT 'SERVICE',
  `severity` VARCHAR(16) NOT NULL DEFAULT 'MEDIUM',
  `state` VARCHAR(24) NOT NULL DEFAULT 'OPEN',
  `sla_due_at` DATETIME(6) NULL,
  `summary` TEXT NOT NULL,
  `resolution_note` TEXT NULL,
  `resolved_at` DATETIME(6) NULL,
  `closed_at` DATETIME(6) NULL,
  `created_at` DATETIME(6) NOT NULL,
  `created_actor` VARCHAR(128) NOT NULL,
  `updated_at` DATETIME(6) NOT NULL,
  `updated_actor` VARCHAR(128) NOT NULL,
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t22_01` (`org_id`, `id`),
  UNIQUE KEY `uq_t22_02` (`org_id`, `complaint_no`),
  KEY `ix_t22_01` (`org_id`, `unit_id`, `state`, `sla_due_at`),
  KEY `ix_t22_02` (`org_id`, `booking_id`),
  KEY `ix_t22_03` (`customer_user_id`, `created_at`),
  CONSTRAINT `ck_t22_severity` CHECK (`severity` IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  CONSTRAINT `ck_t22_state` CHECK (`state` IN ('OPEN','IN_PROGRESS','ESCALATED','RESOLVED','CLOSED')),
  CONSTRAINT `ck_t22_ver` CHECK (`row_version` >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `sync_conflicts` (
  `id` BINARY(16) NOT NULL,
  `org_id` BINARY(16) NOT NULL,
  `unit_id` BINARY(16) NOT NULL,
  `entity_code` VARCHAR(64) NOT NULL,
  `entity_id` BINARY(16) NOT NULL,
  `conflict_kind` VARCHAR(64) NOT NULL DEFAULT 'VERSION_DIVERGENCE',
  `local_version` INT UNSIGNED NOT NULL DEFAULT 1,
  `remote_version` INT UNSIGNED NOT NULL DEFAULT 1,
  `local_payload` JSON NOT NULL,
  `remote_payload` JSON NOT NULL,
  `state` VARCHAR(24) NOT NULL DEFAULT 'OPEN',
  `resolution_strategy` VARCHAR(64) NULL,
  `resolved_by_user_id` BINARY(16) NULL,
  `resolved_at` DATETIME(6) NULL,
  `resolution_note` TEXT NULL,
  `created_at` DATETIME(6) NOT NULL,
  `created_actor` VARCHAR(128) NOT NULL,
  `updated_at` DATETIME(6) NOT NULL,
  `updated_actor` VARCHAR(128) NOT NULL,
  `row_version` INT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_t23_01` (`org_id`, `id`),
  KEY `ix_t23_01` (`org_id`, `unit_id`, `state`, `created_at`),
  KEY `ix_t23_02` (`org_id`, `entity_code`, `entity_id`),
  CONSTRAINT `ck_t23_state` CHECK (`state` IN ('OPEN','RESOLVED_LOCAL','RESOLVED_REMOTE','MERGED','DISMISSED')),
  CONSTRAINT `ck_t23_ver` CHECK (`row_version` >= 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

ALTER TABLE `financial_operations` ADD KEY `ix_t17_fk14` (`staff_user_id`);
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_14` FOREIGN KEY (`staff_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `complaints` ADD CONSTRAINT `fk_t22_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `complaints` ADD CONSTRAINT `fk_t22_02` FOREIGN KEY (`org_id`, `booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `complaints` ADD CONSTRAINT `fk_t22_03` FOREIGN KEY (`customer_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `complaints` ADD CONSTRAINT `fk_t22_04` FOREIGN KEY (`assigned_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `sync_conflicts` ADD CONSTRAINT `fk_t23_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `sync_conflicts` ADD CONSTRAINT `fk_t23_02` FOREIGN KEY (`resolved_by_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
