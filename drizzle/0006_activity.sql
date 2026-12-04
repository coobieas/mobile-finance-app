CREATE TABLE `activity_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`user_id` text NOT NULL,
	`local_date` text NOT NULL,
	`name` text NOT NULL,
	`kcal` integer NOT NULL,
	`minutes` integer
);
--> statement-breakpoint
CREATE INDEX `activity_logs_user_date_idx` ON `activity_logs` (`user_id`,`local_date`);--> statement-breakpoint
ALTER TABLE `profiles` ADD `activity_to_target` integer DEFAULT false NOT NULL;