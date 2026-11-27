import { z } from "zod";

import { LIMITS, PROJECT_KIND_VALUES } from "@/config/app";

export const createRunSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(LIMITS.promptMin, `Describe the build in at least ${LIMITS.promptMin} characters`)
    .max(LIMITS.promptMax, `Keep the prompt under ${LIMITS.promptMax} characters`),
  projectKind: z.enum(PROJECT_KIND_VALUES as [string, ...string[]]).default("app"),
  maxAgents: z.coerce.number().int().min(1).max(16).optional(),
});

export type CreateRunBody = z.infer<typeof createRunSchema>;

export const listRunsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(LIMITS.runsListMax).default(LIMITS.runsListDefault),
});
