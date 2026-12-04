CREATE TABLE `measurements` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`user_id` text NOT NULL,
	`local_date` text NOT NULL,
	`waist_cm` real,
	`hips_cm` real,
	`chest_cm` real
);
--> statement-breakpoint
CREATE INDEX `measurements_user_date_idx` ON `measurements` (`user_id`,`local_date`);