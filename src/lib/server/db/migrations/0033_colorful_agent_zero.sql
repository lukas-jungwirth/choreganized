DROP INDEX `meals_household_date_slot_unique`;--> statement-breakpoint
CREATE INDEX `meals_household_date_idx` ON `meals` (`household_id`,`date`);