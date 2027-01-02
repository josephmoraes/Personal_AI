CREATE TABLE `conversations` (
	`id` text PRIMARY KEY NOT NULL,
	`channel` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`last_message` text DEFAULT '' NOT NULL,
	`last_message_at` integer,
	`message_count` integer DEFAULT 0 NOT NULL,
	`ai_reply_count` integer DEFAULT 0 NOT NULL,
	`last_provider` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `conversation_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`conversation_id` text NOT NULL,
	`direction` text NOT NULL,
	`sender_name` text DEFAULT '' NOT NULL,
	`content` text NOT NULL,
	`provider` text,
	`ai_responded` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_conversation_messages_conversation_created` ON `conversation_messages` (`conversation_id`,`created_at`);
--> statement-breakpoint
CREATE TABLE `ai_providers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`available` integer DEFAULT false NOT NULL,
	`model` text DEFAULT '' NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`latency_ms` integer,
	`request_count` integer DEFAULT 0 NOT NULL,
	`failure_count` integer DEFAULT 0 NOT NULL,
	`last_used_at` integer,
	`last_error` text,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `system_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`level` text DEFAULT 'info' NOT NULL,
	`message` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_system_logs_created` ON `system_logs` (`created_at`);
--> statement-breakpoint
CREATE TABLE `admin_settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`scope` text DEFAULT 'personal-ai' NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_conversations_updated` ON `conversations` (`updated_at`);
--> statement-breakpoint
CREATE TABLE `bridge_state` (
	`id` text PRIMARY KEY NOT NULL,
	`snapshot` text NOT NULL,
	`last_seen_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `bridge_commands` (
	`id` text PRIMARY KEY NOT NULL,
	`action` text NOT NULL,
	`payload` text DEFAULT '{}' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`result` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_bridge_commands_status_created` ON `bridge_commands` (`status`,`created_at`);
--> statement-breakpoint
PRAGMA optimize;
