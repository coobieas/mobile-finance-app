CREATE TABLE `meal_set_items` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`set_id` text NOT NULL,
	`position` integer NOT NULL,
	`food_ref` text,
	`name` text NOT NULL,
	`grams` real,
	`kcal` real NOT NULL,
	`protein` real DEFAULT 0 NOT NULL,
	`fat` real DEFAULT 0 NOT NULL,
	`carbs` real DEFAULT 0 NOT NULL,
	`method` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `meal_set_items_set_idx` ON `meal_set_items` (`set_id`);--> statement-breakpoint
CREATE TABLE `meal_sets` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`deleted_at` text,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`last_used_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `meal_sets_user_idx` ON `meal_sets` (`user_id`,`last_used_at`);