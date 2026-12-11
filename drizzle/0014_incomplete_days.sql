CREATE TABLE `incomplete_days` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`user_id` text NOT NULL,
	`local_date` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `incomplete_days_user_date_idx` ON `incomplete_days` (`user_id`,`local_date`);