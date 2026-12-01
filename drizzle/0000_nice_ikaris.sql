CREATE TABLE `accounts` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`account_id` varchar(255) NOT NULL,
	`provider_id` varchar(50) NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` datetime(3),
	`refresh_token_expires_at` datetime(3),
	`scope` varchar(500),
	`password` varchar(255),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `accounts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `document_chunks` (
	`id` varchar(36) NOT NULL,
	`document_id` varchar(36) NOT NULL,
	`subject_id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`chunk_index` int unsigned NOT NULL,
	`page_number` int unsigned NOT NULL DEFAULT 1,
	`heading_path` varchar(500),
	`content` text NOT NULL,
	`embedding` json,
	`token_count` int unsigned NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `document_chunks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `documents` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`subject_id` varchar(36) NOT NULL,
	`title` varchar(255) NOT NULL,
	`source_type` enum('pdf','image','docx','gdrive','html_dblab') NOT NULL,
	`storage_key` varchar(500),
	`external_id` varchar(255),
	`content_hash` char(64) NOT NULL,
	`parse_status` enum('pending','processing','paused_rate_limit','completed','failed') NOT NULL DEFAULT 'pending',
	`total_pages` int unsigned NOT NULL DEFAULT 1,
	`processed_pages` int unsigned NOT NULL DEFAULT 0,
	`raw_markdown` longtext,
	`error_message` text,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `documents_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_docs_user_subject_hash` UNIQUE(`user_id`,`subject_id`,`content_hash`)
);
--> statement-breakpoint
CREATE TABLE `exam_attempts` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`subject_id` varchar(36) NOT NULL,
	`mode` enum('chapter','mock','weakness','interleaved') NOT NULL,
	`config_json` json NOT NULL,
	`item_ids` json NOT NULL,
	`answers_json` json,
	`score` decimal(5,2),
	`correct_count` int unsigned NOT NULL DEFAULT 0,
	`total_count` int unsigned NOT NULL DEFAULT 0,
	`time_spent_sec` int unsigned NOT NULL DEFAULT 0,
	`started_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`completed_at` datetime(3),
	CONSTRAINT `exam_attempts_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `fsrs_cards` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`study_item_id` varchar(36) NOT NULL,
	`state` enum('new','learning','review','relearning') NOT NULL DEFAULT 'new',
	`due` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`stability` double NOT NULL DEFAULT 0,
	`difficulty` double NOT NULL DEFAULT 0,
	`elapsed_days` int unsigned NOT NULL DEFAULT 0,
	`scheduled_days` int unsigned NOT NULL DEFAULT 0,
	`reps` int unsigned NOT NULL DEFAULT 0,
	`lapses` int unsigned NOT NULL DEFAULT 0,
	`consecutive_again` tinyint unsigned NOT NULL DEFAULT 0,
	`last_review` datetime(3),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `fsrs_cards_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_fsrs_user_item` UNIQUE(`user_id`,`study_item_id`)
);
--> statement-breakpoint
CREATE TABLE `review_logs` (
	`id` varchar(36) NOT NULL,
	`card_id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`rating` tinyint unsigned NOT NULL,
	`state_before` enum('new','learning','review','relearning') NOT NULL,
	`elapsed_days` int unsigned NOT NULL DEFAULT 0,
	`scheduled_days` int unsigned NOT NULL DEFAULT 0,
	`duration_ms` int unsigned NOT NULL DEFAULT 0,
	`feynman_explanation` text,
	`ai_feedback_json` json,
	`reviewed_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `review_logs_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`token` varchar(255) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`ip_address` varchar(64),
	`user_agent` varchar(500),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `study_items` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`subject_id` varchar(36) NOT NULL,
	`document_id` varchar(36),
	`item_type` enum('mcq','essay','sql') NOT NULL,
	`topic_tag` varchar(120) NOT NULL DEFAULT 'Chung',
	`taxonomy_tag` enum('01_modification','02_aggregation','03_grouping_having','04_pivoting','05_set_operations','06_relational_division','07_complex_join','08_filtering','09_retrieval','10_complex'),
	`difficulty_level` tinyint unsigned NOT NULL DEFAULT 2,
	`confidence_score` decimal(3,2) NOT NULL DEFAULT '1.00',
	`content_json` json NOT NULL,
	`source_chunk_ids` json,
	`is_verified` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `study_items_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `study_plans_daily` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`plan_date` date NOT NULL,
	`daily_budget_mins` int unsigned NOT NULL DEFAULT 240,
	`overload_ratio` decimal(5,3) NOT NULL DEFAULT '0.000',
	`recovery_mode` enum('none','increase_budget','compress_buffer','core_80_20') NOT NULL DEFAULT 'none',
	`allocations_json` json NOT NULL,
	`completed_mins` int unsigned NOT NULL DEFAULT 0,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `study_plans_daily_id` PRIMARY KEY(`id`),
	CONSTRAINT `uq_plan_user_date` UNIQUE(`user_id`,`plan_date`)
);
--> statement-breakpoint
CREATE TABLE `subjects` (
	`id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`name` varchar(160) NOT NULL,
	`code` varchar(32),
	`exam_date` date NOT NULL,
	`buffer_days` tinyint unsigned NOT NULL DEFAULT 2,
	`severity_weight` decimal(3,2) NOT NULL DEFAULT '1.00',
	`daily_unit_minutes` tinyint unsigned NOT NULL DEFAULT 3,
	`target_retention` decimal(3,2) NOT NULL DEFAULT '0.90',
	`mastery_score` decimal(4,3) NOT NULL DEFAULT '0.000',
	`color` varchar(7) NOT NULL DEFAULT '#2563EB',
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `subjects_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` varchar(36) NOT NULL,
	`name` varchar(120) NOT NULL,
	`email` varchar(255) NOT NULL,
	`email_verified` boolean NOT NULL DEFAULT false,
	`image` varchar(500),
	`daily_budget_mins` int unsigned NOT NULL DEFAULT 240,
	`encrypted_gemini_keys` text,
	`mcp_token_hash` varchar(128),
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email_unique` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `verifications` (
	`id` varchar(36) NOT NULL,
	`identifier` varchar(255) NOT NULL,
	`value` text NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	`updated_at` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
	CONSTRAINT `verifications_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `accounts` ADD CONSTRAINT `accounts_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `document_chunks` ADD CONSTRAINT `document_chunks_document_id_documents_id_fk` FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `document_chunks` ADD CONSTRAINT `document_chunks_subject_id_subjects_id_fk` FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `document_chunks` ADD CONSTRAINT `document_chunks_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_subject_id_subjects_id_fk` FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `exam_attempts` ADD CONSTRAINT `exam_attempts_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `exam_attempts` ADD CONSTRAINT `exam_attempts_subject_id_subjects_id_fk` FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `fsrs_cards` ADD CONSTRAINT `fsrs_cards_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `fsrs_cards` ADD CONSTRAINT `fsrs_cards_study_item_id_study_items_id_fk` FOREIGN KEY (`study_item_id`) REFERENCES `study_items`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `review_logs` ADD CONSTRAINT `review_logs_card_id_fsrs_cards_id_fk` FOREIGN KEY (`card_id`) REFERENCES `fsrs_cards`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `review_logs` ADD CONSTRAINT `review_logs_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `study_items` ADD CONSTRAINT `study_items_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `study_items` ADD CONSTRAINT `study_items_subject_id_subjects_id_fk` FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `study_items` ADD CONSTRAINT `study_items_document_id_documents_id_fk` FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `study_plans_daily` ADD CONSTRAINT `study_plans_daily_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `subjects` ADD CONSTRAINT `subjects_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `idx_chunks_user_subject` ON `document_chunks` (`user_id`,`subject_id`,`document_id`);--> statement-breakpoint
CREATE INDEX `idx_attempts_user_subject_mode` ON `exam_attempts` (`user_id`,`subject_id`,`mode`,`completed_at`);--> statement-breakpoint
CREATE INDEX `idx_fsrs_user_due` ON `fsrs_cards` (`user_id`,`state`,`due`);--> statement-breakpoint
CREATE INDEX `idx_logs_user_card_time` ON `review_logs` (`user_id`,`card_id`,`reviewed_at`);--> statement-breakpoint
CREATE INDEX `idx_items_user_subject_type` ON `study_items` (`user_id`,`subject_id`,`item_type`,`is_verified`);--> statement-breakpoint
CREATE INDEX `idx_items_sql_taxonomy` ON `study_items` (`user_id`,`item_type`,`taxonomy_tag`);