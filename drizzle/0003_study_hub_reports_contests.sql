-- K-Practice Migration 0003: Subject Hub slug/prefix, Question Reports, Weekly Leaderboard opt-in & Mock Contests
-- Compatible with MySQL 8.0 Local and TiDB Cloud Starter Free (utf8mb4_unicode_ci)

ALTER TABLE `users`
  ADD COLUMN `class_code` varchar(24) NULL AFTER `feynman_gate_enabled`,
  ADD COLUMN `leaderboard_opt_in` tinyint(1) NOT NULL DEFAULT 0 AFTER `class_code`;

ALTER TABLE `subjects`
  ADD COLUMN `slug` varchar(120) NULL AFTER `code`,
  ADD COLUMN `department_prefix` varchar(16) NULL AFTER `slug`,
  ADD INDEX `idx_subjects_slug` (`slug`);

CREATE TABLE IF NOT EXISTS `question_reports` (
  `id` varchar(36) NOT NULL,
  `user_id` varchar(36) NOT NULL,
  `study_item_id` varchar(36) NOT NULL,
  `subject_id` varchar(36) NOT NULL,
  `reason` enum('wrong_answer','typo_formula','outdated','sql_test_bug','other') NOT NULL,
  `description` text NOT NULL,
  `status` enum('open','reviewing','resolved','dismissed') NOT NULL DEFAULT 'open',
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `resolved_at` datetime(3) NULL,
  PRIMARY KEY (`id`),
  INDEX `idx_qreports_item_status` (`study_item_id`, `status`),
  INDEX `idx_qreports_user_created` (`user_id`, `created_at`),
  CONSTRAINT `fk_qreports_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_qreports_item` FOREIGN KEY (`study_item_id`) REFERENCES `study_items` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_qreports_subject` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mock_contests` (
  `id` varchar(36) NOT NULL,
  `creator_user_id` varchar(36) NOT NULL,
  `subject_id` varchar(36) NOT NULL,
  `title` varchar(160) NOT NULL,
  `share_code` varchar(16) NOT NULL,
  `item_ids` json NOT NULL,
  `duration_mins` int unsigned NOT NULL DEFAULT 45,
  `shuffle_options` tinyint(1) NOT NULL DEFAULT 1,
  `starts_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `ends_at` datetime(3) NULL,
  `is_public` tinyint(1) NOT NULL DEFAULT 1,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `mock_contests_share_code_unique` (`share_code`),
  INDEX `idx_contests_subject_created` (`subject_id`, `created_at`),
  INDEX `idx_contests_creator` (`creator_user_id`, `created_at`),
  CONSTRAINT `fk_contests_creator` FOREIGN KEY (`creator_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_contests_subject` FOREIGN KEY (`subject_id`) REFERENCES `subjects` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `mock_contest_entries` (
  `id` varchar(36) NOT NULL,
  `contest_id` varchar(36) NOT NULL,
  `user_id` varchar(36) NOT NULL,
  `exam_attempt_id` varchar(36) NOT NULL,
  `score` decimal(5,2) NOT NULL DEFAULT '0.00',
  `correct_count` int unsigned NOT NULL DEFAULT 0,
  `total_count` int unsigned NOT NULL DEFAULT 0,
  `time_spent_sec` int unsigned NOT NULL DEFAULT 0,
  `submitted_at` datetime(3) NULL,
  `created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_contest_user` (`contest_id`, `user_id`),
  INDEX `idx_contest_entries_rank` (`contest_id`, `score`, `time_spent_sec`),
  CONSTRAINT `fk_contest_entries_contest` FOREIGN KEY (`contest_id`) REFERENCES `mock_contests` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_contest_entries_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_contest_entries_attempt` FOREIGN KEY (`exam_attempt_id`) REFERENCES `exam_attempts` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
