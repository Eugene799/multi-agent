import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const agents = pgTable("agents", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  discipline: text("discipline").notNull(),
  phase: text("phase").notNull(),
  modelTier: text("model_tier").notNull(),
  description: text("description").notNull(),
  capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    title: text("title").notNull(),
    prompt: text("prompt").notNull(),
    projectKind: text("project_kind").notNull(),
    status: text("status").notNull().default("planned"),
    agentCount: integer("agent_count").notNull(),
    maxAgents: integer("max_agents").notNull().default(16),
    plannerVersion: text("planner_version").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("runs_created_at_idx").on(table.createdAt)],
);

export const runAgents = pgTable(
  "run_agents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    agentKey: text("agent_key")
      .notNull()
      .references(() => agents.key, { onDelete: "restrict" }),
    position: integer("position").notNull(),
    reason: text("reason").notNull(),
    status: text("status").notNull().default("queued"),
    provider: text("provider"),
    model: text("model"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("run_agents_run_agent_idx").on(table.runId, table.agentKey),
    index("run_agents_run_position_idx").on(table.runId, table.position),
  ],
);

/** Append-only build log. One row per thing that actually happened on a run. */
export const runEvents = pgTable(
  "run_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    level: text("level").notNull().default("info"),
    source: text("source").notNull().default("orchestrator"),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("run_events_run_created_idx").on(table.runId, table.createdAt)],
);

/** Files a run has written into its workspace tree. */
export const artifacts = pgTable(
  "artifacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    kind: text("kind").notNull().default("source"),
    bytes: integer("bytes").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("artifacts_run_path_idx").on(table.runId, table.path),
    index("artifacts_run_created_idx").on(table.runId, table.createdAt),
  ],
);

/** Test suites and cases reported by a run's verification step. */
export const testResults = pgTable(
  "test_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    suite: text("suite").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull().default("passed"),
    durationMs: integer("duration_ms").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("test_results_run_idx").on(table.runId, table.createdAt)],
);

/**
 * One row per real provider request. Records the status, the measured latency
 * and whatever token usage the provider reported, so the UI can show actual
 * calls and costs are auditable rather than inferred.
 */
export const providerCalls = pgTable(
  "provider_calls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").references(() => runs.id, { onDelete: "set null" }),
    agentKey: text("agent_key"),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    endpoint: text("endpoint").notNull(),
    purpose: text("purpose").notNull().default("connection_test"),
    ok: boolean("ok").notNull(),
    httpStatus: integer("http_status"),
    latencyMs: integer("latency_ms").notNull().default(0),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    totalTokens: integer("total_tokens"),
    requestId: text("request_id"),
    finishReason: text("finish_reason"),
    responseText: text("response_text"),
    errorText: text("error_text"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("provider_calls_created_idx").on(table.createdAt),
    index("provider_calls_provider_idx").on(table.provider, table.createdAt),
  ],
);

/** Single-row-per-scope settings, validated by the API before they are stored. */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AgentRow = typeof agents.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
export type RunAgentRow = typeof runAgents.$inferSelect;
export type RunEventRow = typeof runEvents.$inferSelect;
export type ArtifactRow = typeof artifacts.$inferSelect;
export type TestResultRow = typeof testResults.$inferSelect;
export type ProviderCallRow = typeof providerCalls.$inferSelect;
export type AppSettingRow = typeof appSettings.$inferSelect;
