ALTER TABLE `automations` ADD `action` text DEFAULT 'notify_owner' NOT NULL;
--> statement-breakpoint
ALTER TABLE `automations` ADD `target` text DEFAULT 'personal' NOT NULL;
--> statement-breakpoint
ALTER TABLE `automations` ADD `next_run_at` integer;
--> statement-breakpoint
ALTER TABLE `automations` ADD `last_run_at` integer;
--> statement-breakpoint
ALTER TABLE `automations` ADD `last_status` text DEFAULT 'never' NOT NULL;
--> statement-breakpoint
ALTER TABLE `automations` ADD `run_count` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `automations` ADD `updated_at` integer;
--> statement-breakpoint
ALTER TABLE `bridge_commands` ADD `attempts` integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE `bridge_commands` ADD `lease_expires_at` integer;
--> statement-breakpoint
ALTER TABLE `bridge_commands` ADD `completed_at` integer;
--> statement-breakpoint
CREATE TABLE `mobile_devices` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `token_hash` text NOT NULL,
  `scopes` text DEFAULT 'read' NOT NULL,
  `push_token` text,
  `last_seen_at` integer,
  `revoked_at` integer,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_mobile_devices_token_hash` ON `mobile_devices` (`token_hash`);
--> statement-breakpoint
CREATE TABLE `mobile_pairings` (
  `id` text PRIMARY KEY NOT NULL,
  `code_hash` text NOT NULL,
  `name` text NOT NULL,
  `scopes` text DEFAULT 'read,control' NOT NULL,
  `expires_at` integer NOT NULL,
  `used_at` integer,
  `created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_mobile_pairings_code_hash` ON `mobile_pairings` (`code_hash`);
--> statement-breakpoint
CREATE INDEX `idx_automations_due` ON `automations` (`enabled`,`next_run_at`);
--> statement-breakpoint
CREATE INDEX `idx_bridge_commands_lease` ON `bridge_commands` (`status`,`lease_expires_at`);
--> statement-breakpoint
PRAGMA optimize;
