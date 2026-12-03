-- Migration 0002: Shared Catalog (is_system) & Per-User Subject Settings

CREATE TABLE IF NOT EXISTS `user_subject_settings` (
  `id` varchar(36) NOT NULL,
  `user_id` varchar(36) NOT NULL,
  `subject_id` varchar(36) NOT NULL,
  `exam_date` date NOT NULL,
  `buffer_days` tinyint unsigned NOT NULL DEFAULT 2,
  `severity_weight` decimal(3,2) NOT NULL DEFAULT '1.00',
  `daily_unit_minutes` tinyint unsigned NOT NULL DEFAULT 3,
  `target_retention` decimal(3,2) NOT NULL DEFAULT '0.90',
  `mastery_score` decimal(4,3) NOT NULL DEFAULT '0.000',
  `color` varchar(7) NOT NULL DEFAULT '#2563EB',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_user_subj_settings` (`user_id`, `subject_id`),
  CONSTRAINT `fk_uss_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_uss_subject` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
