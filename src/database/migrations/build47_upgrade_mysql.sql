-- MRASIM ERP Build 46 -> Build 47 Upgrade Migration (MySQL 8.0+)
ALTER TABLE `org_units` ADD COLUMN `runtime_policy` JSON NULL AFTER `currency_policy`;
ALTER TABLE `users`
  ADD COLUMN `customer_type` VARCHAR(32) NOT NULL DEFAULT 'INDIVIDUAL' AFTER `notification_preferences`,
  ADD COLUMN `company_name` VARCHAR(160) NULL AFTER `customer_type`,
  ADD COLUMN `loyalty_tier` VARCHAR(32) NOT NULL DEFAULT 'STANDARD' AFTER `company_name`,
  ADD COLUMN `crm_notes` TEXT NULL AFTER `loyalty_tier`;
ALTER TABLE `financial_operations` ADD COLUMN `staff_user_id` BINARY(16) NULL AFTER `executed_by_user_id`;

-- =============================================================================
-- BUILD 47 MODULAR SQL EXTENSIONS (t22: complaints, t23: sync_conflicts)
-- =============================================================================

CREATE TABLE IF NOT EXISTS `complaints` (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `sync_conflicts` (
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
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `financial_operations` ADD KEY `ix_t17_fk14` (`staff_user_id`);
ALTER TABLE `financial_operations` ADD CONSTRAINT `fk_t17_14` FOREIGN KEY (`staff_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `complaints` ADD CONSTRAINT `fk_t22_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `complaints` ADD CONSTRAINT `fk_t22_02` FOREIGN KEY (`org_id`, `booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `complaints` ADD CONSTRAINT `fk_t22_03` FOREIGN KEY (`customer_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `complaints` ADD CONSTRAINT `fk_t22_04` FOREIGN KEY (`assigned_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `sync_conflicts` ADD CONSTRAINT `fk_t23_01` FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
ALTER TABLE `sync_conflicts` ADD CONSTRAINT `fk_t23_02` FOREIGN KEY (`resolved_by_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;
