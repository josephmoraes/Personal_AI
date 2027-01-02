import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const learningSignals = sqliteTable("learning_signals", {
  id: text("id").primaryKey(), userId: text("user_id").notNull(),
  kind: text("kind", { enum: ["taskCategory", "newsTopic"] }).notNull(),
  value: text("value").notNull(), day: text("day").notNull(),
}, table => ({ userDay: index("idx_learning_signals_user_day").on(table.userId, table.day) }));

export const personalNotifications = sqliteTable("personal_notifications", {
  id: text("id").primaryKey(), userId: text("user_id").notNull(),
  kind: text("kind", { enum: ["task", "agenda", "finance", "insight", "focus"] }).notNull(),
  title: text("title").notNull(), detail: text("detail").notNull(),
  page: text("page").notNull(), createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  readAt: integer("read_at", { mode: "timestamp_ms" }),
}, table => ({ userTime: index("idx_personal_notifications_user_time").on(table.userId, table.createdAt) }));

export const financeEntries = sqliteTable("finance_entries", {
  id: text("id").primaryKey(), userId: text("user_id").notNull(),
  kind: text("kind", { enum: ["income", "expense", "bill"] }).notNull(),
  title: text("title").notNull(), category: text("category").notNull(),
  amountCents: integer("amount_cents").notNull(), date: text("date").notNull(),
  paidAt: text("paid_at"), reminderId: text("reminder_id"),
  expected: integer("expected", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
}, table => ({ userDate: index("idx_finance_entries_user_date").on(table.userId, table.date) }));

export const financeGoals = sqliteTable("finance_goals", {
  id: text("id").primaryKey(), userId: text("user_id").notNull(), title: text("title").notNull(),
  targetCents: integer("target_cents").notNull(), savedCents: integer("saved_cents").notNull().default(0),
  targetDate: text("target_date"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
}, table => ({ userIdx: index("idx_finance_goals_user").on(table.userId) }));

export const personalItems = sqliteTable("personal_items", {
  completedAt: text("completed_at"),
  importance: text("importance", { enum: ["low", "normal", "high"] }),
  pinned: integer("pinned", { mode: "boolean" }).notNull().default(false),
  id: text("id").primaryKey(), userId: text("user_id").notNull().default("owner"), type: text("type", { enum: ["task", "note", "event", "reminder"] }).notNull(), title: text("title").notNull(), content: text("content").notNull().default(""), status: text("status", { enum: ["open", "done", "archived"] }).notNull().default("open"), category: text("category").notNull().default("Pessoal"), dueAt: text("due_at"), createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(), updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const profileSettings = sqliteTable("profile_settings", {
  userId: text("user_id").primaryKey(), value: text("value").notNull(), updatedAt: integer("updated_at").notNull(),
});
export const wellnessSettings = sqliteTable("wellness_settings", {
  userId: text("user_id").primaryKey(), value: text("value").notNull(), updatedAt: integer("updated_at").notNull(),
});
export const wellnessLogs = sqliteTable("wellness_logs", {
  id: text("id").primaryKey(), userId: text("user_id").notNull(),
  kind: text("kind", { enum: ["workout", "habit", "water", "sleep", "meal"] }).notNull(),
  date: text("date").notNull(), value: text("value").notNull(), updatedAt: integer("updated_at").notNull(),
}, table => ({ userDate: index("idx_wellness_logs_user_date").on(table.userId, table.date) }));
export const recurringOccurrences = sqliteTable("recurring_occurrences", {
  id: text("id").primaryKey(), userId: text("user_id").notNull(), ruleId: text("rule_id").notNull(), date: text("date").notNull(),
}, table => ({ userRule: index("idx_recurring_occurrences_user_rule").on(table.userId, table.ruleId) }));
export const noteLinks = sqliteTable("note_links", {
  noteId: text("note_id").notNull().references(() => personalItems.id, { onDelete: "cascade" }),
  itemId: text("item_id").notNull().references(() => personalItems.id, { onDelete: "cascade" }),
}, table => ({ pair: uniqueIndex("idx_note_links_pair").on(table.noteId, table.itemId) }));
export const assistantMessages = sqliteTable("assistant_messages", { id:text("id").primaryKey(), userId:text("user_id").notNull().default("owner"), role:text("role",{enum:["user","assistant"]}).notNull(), content:text("content").notNull(), createdAt:integer("created_at",{mode:"timestamp_ms"}).notNull() });
export const automations = sqliteTable("automations", { id:text("id").primaryKey(), userId:text("user_id").notNull().default("owner"), title:text("title").notNull(), description:text("description").notNull().default(""), schedule:text("schedule").notNull().default("manual"), action:text("action").notNull().default("notify_owner"), target:text("target").notNull().default("personal"), nextRunAt:integer("next_run_at",{mode:"timestamp_ms"}), lastRunAt:integer("last_run_at",{mode:"timestamp_ms"}), lastStatus:text("last_status").notNull().default("never"), runCount:integer("run_count").notNull().default(0), enabled:integer("enabled",{mode:"boolean"}).notNull().default(true), createdAt:integer("created_at",{mode:"timestamp_ms"}).notNull(), updatedAt:integer("updated_at",{mode:"timestamp_ms"}) });
export const activities = sqliteTable("activities", { id:text("id").primaryKey(), kind:text("kind").notNull(), title:text("title").notNull(), detail:text("detail").notNull().default(""), createdAt:integer("created_at",{mode:"timestamp_ms"}).notNull() });

export const conversations = sqliteTable("conversations", {
  id: text("id").primaryKey(),
  channel: text("channel").notNull(),
  kind: text("kind", { enum: ["private", "group", "assistant"] }).notNull(),
  name: text("name").notNull(),
  lastMessage: text("last_message").notNull().default(""),
  lastMessageAt: integer("last_message_at", { mode: "timestamp_ms" }),
  messageCount: integer("message_count").notNull().default(0),
  aiReplyCount: integer("ai_reply_count").notNull().default(0),
  lastProvider: text("last_provider"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const conversationMessages = sqliteTable("conversation_messages", {
  id: text("id").primaryKey(),
  conversationId: text("conversation_id").notNull(),
  direction: text("direction", { enum: ["incoming", "outgoing", "system"] }).notNull(),
  senderName: text("sender_name").notNull().default(""),
  content: text("content").notNull(),
  provider: text("provider"),
  aiResponded: integer("ai_responded", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const aiProviders = sqliteTable("ai_providers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  available: integer("available", { mode: "boolean" }).notNull().default(false),
  model: text("model").notNull().default(""),
  priority: integer("priority").notNull().default(0),
  latencyMs: integer("latency_ms"),
  requestCount: integer("request_count").notNull().default(0),
  failureCount: integer("failure_count").notNull().default(0),
  lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  lastError: text("last_error"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const systemLogs = sqliteTable("system_logs", {
  id: text("id").primaryKey(),
  source: text("source").notNull(),
  level: text("level", { enum: ["info", "warning", "error"] }).notNull().default("info"),
  message: text("message").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
});

export const adminSettings = sqliteTable("admin_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  scope: text("scope").notNull().default("personal-ai"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const bridgeState = sqliteTable("bridge_state", {
  id: text("id").primaryKey(),
  snapshot: text("snapshot").notNull(),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const bridgeCommands = sqliteTable("bridge_commands", {
  id: text("id").primaryKey(), requesterUserId: text("requester_user_id").notNull().default("owner"), requesterDeviceId: text("requester_device_id"),
  action: text("action").notNull(),
  payload: text("payload").notNull().default("{}"),
  status: text("status", { enum: ["pending", "running", "succeeded", "failed"] }).notNull().default("pending"),
  result: text("result"),
  attempts: integer("attempts").notNull().default(0),
  leaseExpiresAt: integer("lease_expires_at", { mode: "timestamp_ms" }),
  completedAt: integer("completed_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const appUsers = sqliteTable("app_users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email"),
  externalAuthId: text("external_auth_id"),
  role: text("role", { enum: ["owner", "member"] }).notNull().default("member"),
  permissions: text("permissions").notNull().default("assistant.chat,tasks.manage,automations.manage"),
  status: text("status", { enum: ["active", "disabled"] }).notNull().default("active"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
}, table => ({ externalAuthIdx: index("idx_app_users_external_auth").on(table.externalAuthId) }));

export const mobileDevices = sqliteTable("mobile_devices", {
  id: text("id").primaryKey(), userId: text("user_id").notNull().default("owner"), name: text("name").notNull(), tokenHash: text("token_hash").notNull(), scopes: text("scopes").notNull().default("read"), pushToken: text("push_token"), lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }), revokedAt: integer("revoked_at", { mode: "timestamp_ms" }), createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(), updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
}, table => ({ tokenHashIdx: index("idx_mobile_devices_token_hash").on(table.tokenHash) }));

export const mobilePairings = sqliteTable("mobile_pairings", {
  id: text("id").primaryKey(), userId: text("user_id").notNull().default("owner"), codeHash: text("code_hash").notNull(), name: text("name").notNull(), scopes: text("scopes").notNull().default("read"), expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(), usedAt: integer("used_at", { mode: "timestamp_ms" }), createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
}, table => ({ codeHashIdx: index("idx_mobile_pairings_code_hash").on(table.codeHash) }));
