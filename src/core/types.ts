import type { Phase, ProjectKind } from "@/config/app";

export type ModelTier = "fast" | "build" | "review";

export type AgentDefinition = {
  key: string;
  name: string;
  role: string;
  discipline: string;
  phase: Phase;
  modelTier: ModelTier;
  /** Higher wins when a plan must be trimmed to the agent limit. */
  priority: number;
  /** Kinds where this agent is always part of the plan. */
  requiredFor: ProjectKind[];
  /** Kinds where this agent joins when the prompt calls for it. */
  activeFor: ProjectKind[];
  /** Lowercase phrases that pull this agent in regardless of kind. */
  triggers: string[];
  description: string;
  capabilities: string[];
};

export type PlannedAgent = {
  key: string;
  reason: string;
  priority: number;
};

export type RunPlan = {
  title: string;
  projectKind: ProjectKind;
  plannerVersion: string;
  agents: PlannedAgent[];
};

export type RunStatus = "planned" | "queued" | "running" | "complete" | "failed" | "cancelled";

export type RunRecord = {
  id: string;
  title: string;
  prompt: string;
  projectKind: ProjectKind;
  status: RunStatus;
  agentCount: number;
  plannerVersion: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  createdAt: string;
  updatedAt: string;
};

export type RunAgentRecord = {
  agentKey: string;
  name: string;
  role: string;
  discipline: string;
  phase: Phase;
  modelTier: ModelTier;
  description: string;
  capabilities: string[];
  position: number;
  reason: string;
  status: string;
  /** Model snapshot resolved from settings when the run was planned. */
  provider: string | null;
  model: string | null;
};

export type RunDetail = RunRecord & { agents: RunAgentRecord[] };

export type RunEventRecord = {
  id: string;
  level: "info" | "warn" | "error" | "success";
  source: string;
  message: string;
  createdAt: string;
};

export type ArtifactRecord = {
  id: string;
  path: string;
  kind: string;
  bytes: number;
  createdAt: string;
};

export type TestResultRecord = {
  id: string;
  runId: string;
  suite: string;
  name: string;
  status: "passed" | "failed" | "skipped";
  durationMs: number;
  createdAt: string;
};

export type ProviderCallRecord = {
  id: string;
  runId: string | null;
  agentKey: string | null;
  provider: string;
  model: string;
  endpoint: string;
  purpose: string;
  ok: boolean;
  httpStatus: number | null;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  requestId: string | null;
  finishReason: string | null;
  responseText: string | null;
  errorText: string | null;
  createdAt: string;
};

export type ProviderCallStats = {
  calls: number;
  succeeded: number;
  failed: number;
  avgLatencyMs: number | null;
  lastAt: string | null;
  inputTokens: number;
  outputTokens: number;
};

export type RunStats = {
  total: number;
  planned: number;
  running: number;
  complete: number;
  failed: number;
  cancelled: number;
  avgDurationMs: number | null;
  successRate: number | null;
};
