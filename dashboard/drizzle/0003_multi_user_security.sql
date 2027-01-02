CREATE TABLE `app_users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text,
	`external_auth_id` text,
	`role` text DEFAULT 'member' NOT NULL,
	`permissions` text DEFAULT 'assistant.chat,tasks.manage,automations.manage' NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_app_users_external_auth` ON `app_users` (`external_auth_id`);
--> statement-breakpoint
INSERT INTO `app_users` (`id`,`name`,`role`,`permissions`,`status`,`created_at`,`updated_at`) VALUES ('owner','Joseph','owner','*','active',unixepoch()*1000,unixepoch()*1000);
--> statement-breakpoint
ALTER TABLE `personal_items` ADD `user_id` text DEFAULT 'owner' NOT NULL;
--> statement-breakpoint
ALTER TABLE `assistant_messages` ADD `user_id` text DEFAULT 'owner' NOT NULL;
--> statement-breakpoint
ALTER TABLE `automations` ADD `user_id` text DEFAULT 'owner' NOT NULL;
--> statement-breakpoint
ALTER TABLE `bridge_commands` ADD `requester_user_id` text DEFAULT 'owner' NOT NULL;
--> statement-breakpoint
ALTER TABLE `bridge_commands` ADD `requester_device_id` text;
--> statement-breakpoint
ALTER TABLE `mobile_devices` ADD `user_id` text DEFAULT 'owner' NOT NULL;
--> statement-breakpoint
ALTER TABLE `mobile_pairings` ADD `user_id` text DEFAULT 'owner' NOT NULL;
--> statement-breakpoint
CREATE INDEX `idx_personal_items_user` ON `personal_items` (`user_id`);
--> statement-breakpoint
CREATE INDEX `idx_assistant_messages_user` ON `assistant_messages` (`user_id`);
--> statement-breakpoint
CREATE INDEX `idx_automations_user` ON `automations` (`user_id`);
--> statement-breakpoint
CREATE INDEX `idx_mobile_devices_user` ON `mobile_devices` (`user_id`);
--> statement-breakpoint
PRAGMA optimize;
