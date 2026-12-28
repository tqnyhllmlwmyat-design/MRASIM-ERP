-- MRASIM ERP Build 46 -> Build 47 Upgrade Migration (SQLite)
ALTER TABLE `org_units` ADD COLUMN `runtime_policy` TEXT;
ALTER TABLE `users` ADD COLUMN `customer_type` TEXT NOT NULL DEFAULT 'INDIVIDUAL';
ALTER TABLE `users` ADD COLUMN `company_name` TEXT;
ALTER TABLE `users` ADD COLUMN `loyalty_tier` TEXT NOT NULL DEFAULT 'STANDARD';
ALTER TABLE `users` ADD COLUMN `crm_notes` TEXT;
ALTER TABLE `financial_operations` ADD COLUMN `staff_user_id` BLOB REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT;

-- =============================================================================
-- BUILD 47 MODULAR SQL EXTENSIONS (t22: complaints, t23: sync_conflicts)
-- =============================================================================

CREATE TABLE IF NOT EXISTS `complaints` (
  `id` BLOB NOT NULL CHECK (length(`id`) = 16),
  `org_id` BLOB NOT NULL CHECK (length(`org_id`) = 16),
  `unit_id` BLOB NOT NULL CHECK (length(`unit_id`) = 16),
  `booking_id` BLOB CHECK (`booking_id` IS NULL OR length(`booking_id`) = 16),
  `customer_user_id` BLOB CHECK (`customer_user_id` IS NULL OR length(`customer_user_id`) = 16),
  `assigned_user_id` BLOB CHECK (`assigned_user_id` IS NULL OR length(`assigned_user_id`) = 16),
  `complaint_no` TEXT NOT NULL,
  `category` TEXT NOT NULL DEFAULT 'SERVICE',
  `severity` TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (`severity` IN ('LOW','MEDIUM','HIGH','CRITICAL')),
  `state` TEXT NOT NULL DEFAULT 'OPEN' CHECK (`state` IN ('OPEN','IN_PROGRESS','ESCALATED','RESOLVED','CLOSED')),
  `sla_due_at` TEXT,
  `summary` TEXT NOT NULL,
  `resolution_note` TEXT,
  `resolved_at` TEXT,
  `closed_at` TEXT,
  `created_at` TEXT NOT NULL,
  `created_actor` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL,
  `updated_actor` TEXT NOT NULL,
  `row_version` INTEGER NOT NULL DEFAULT 1 CHECK (`row_version` >= 1),
  PRIMARY KEY (`id`),
  UNIQUE (`org_id`, `id`),
  UNIQUE (`org_id`, `complaint_no`),
  FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY (`org_id`, `booking_id`) REFERENCES `bookings` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY (`customer_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY (`assigned_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS `sync_conflicts` (
  `id` BLOB NOT NULL CHECK (length(`id`) = 16),
  `org_id` BLOB NOT NULL CHECK (length(`org_id`) = 16),
  `unit_id` BLOB NOT NULL CHECK (length(`unit_id`) = 16),
  `entity_code` TEXT NOT NULL,
  `entity_id` BLOB NOT NULL CHECK (length(`entity_id`) = 16),
  `conflict_kind` TEXT NOT NULL DEFAULT 'VERSION_DIVERGENCE',
  `local_version` INTEGER NOT NULL DEFAULT 1,
  `remote_version` INTEGER NOT NULL DEFAULT 1,
  `local_payload` TEXT NOT NULL,
  `remote_payload` TEXT NOT NULL,
  `state` TEXT NOT NULL DEFAULT 'OPEN' CHECK (`state` IN ('OPEN','RESOLVED_LOCAL','RESOLVED_REMOTE','MERGED','DISMISSED')),
  `resolution_strategy` TEXT,
  `resolved_by_user_id` BLOB CHECK (`resolved_by_user_id` IS NULL OR length(`resolved_by_user_id`) = 16),
  `resolved_at` TEXT,
  `resolution_note` TEXT,
  `created_at` TEXT NOT NULL,
  `created_actor` TEXT NOT NULL,
  `updated_at` TEXT NOT NULL,
  `updated_actor` TEXT NOT NULL,
  `row_version` INTEGER NOT NULL DEFAULT 1 CHECK (`row_version` >= 1),
  PRIMARY KEY (`id`),
  UNIQUE (`org_id`, `id`),
  FOREIGN KEY (`org_id`, `unit_id`) REFERENCES `org_units` (`org_id`, `id`) ON UPDATE RESTRICT ON DELETE RESTRICT,
  FOREIGN KEY (`resolved_by_user_id`) REFERENCES `users` (`id`) ON UPDATE RESTRICT ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS `ix_t17_fk14` ON `financial_operations` (`staff_user_id`);
CREATE INDEX IF NOT EXISTS `ix_t22_01` ON `complaints` (`org_id`, `unit_id`, `state`, `sla_due_at`);
CREATE INDEX IF NOT EXISTS `ix_t22_02` ON `complaints` (`org_id`, `booking_id`);
CREATE INDEX IF NOT EXISTS `ix_t22_03` ON `complaints` (`customer_user_id`, `created_at`);
CREATE INDEX IF NOT EXISTS `ix_t23_01` ON `sync_conflicts` (`org_id`, `unit_id`, `state`, `created_at`);
CREATE INDEX IF NOT EXISTS `ix_t23_02` ON `sync_conflicts` (`org_id`, `entity_code`, `entity_id`);
