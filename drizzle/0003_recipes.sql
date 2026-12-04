ALTER TABLE `foods` ADD `yield_grams` real;--> statement-breakpoint
ALTER TABLE `foods` ADD `servings` integer;--> statement-breakpoint
ALTER TABLE `recipe_items` ADD `position` integer DEFAULT 0 NOT NULL;