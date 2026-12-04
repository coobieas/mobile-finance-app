CREATE TABLE `day_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`user_id` text NOT NULL,
	`local_date` text NOT NULL,
	`text` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `day_notes_user_date_idx` ON `day_notes` (`user_id`,`local_date`);