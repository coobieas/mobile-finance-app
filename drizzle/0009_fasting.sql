CREATE TABLE `fasts` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`user_id` text NOT NULL,
	`started_at` text NOT NULL,
	`ended_at` text,
	`target_hours` integer NOT NULL,
	`notify` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `fasts_user_started_idx` ON `fasts` (`user_id`,`started_at`);