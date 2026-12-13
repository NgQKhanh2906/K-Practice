-- K-Practice Migration 0004: Canonical Study Guides (study-guide.v1.json)
-- Compatible with MySQL 8.0 Local and TiDB Cloud Starter Free (utf8mb4_unicode_ci)

CREATE TABLE IF NOT EXISTS `study_guides` (
  `id` varchar(36) NOT NULL,
  `user_id` varchar(36) NOT NULL,
  `subject_id` varchar(36) NULL,
  `slug` varchar(120) NOT NULL,
  `subject_name` varchar(160) NOT NULL,
  `profile` enum('A_STEM_ESSAY','B_THEORY_MCQ','C_STEM_MIXED') NOT NULL DEFAULT 'A_STEM_ESSAY',
  `pdf_preset` enum('a4-source-of-truth','compact-cheatsheet') NOT NULL DEFAULT 'a4-source-of-truth',
  `is_system` tinyint(1) NOT NULL DEFAULT 0,
  `coverage_percent` int unsigned NOT NULL DEFAULT 100,
  `audit_status` enum('PASS','FAIL') NOT NULL DEFAULT 'PASS',
  `guide_json` json NOT NULL,
  `bank_manifest_json` json NOT NULL,
  `source_inventory_json` json NOT NULL,
  `audit_report_json` json NOT NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_study_guides_user_slug` (`user_id`, `slug`),
  INDEX `idx_study_guides_subject` (`subject_id`),
  INDEX `idx_study_guides_system` (`is_system`, `updated_at`),
  CONSTRAINT `fk_study_guides_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_study_guides_subject` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
