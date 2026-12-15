CREATE TABLE `birthday_notices` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`member_id` text NOT NULL,
	`celebrant_id` text NOT NULL,
	`birthday_date` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`celebrant_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `birthday_notices_once_unique` ON `birthday_notices` (`member_id`,`celebrant_id`,`birthday_date`);--> statement-breakpoint
ALTER TABLE `members` ADD `notify_birthdays` integer DEFAULT true NOT NULL;