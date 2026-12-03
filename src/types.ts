import { z } from "zod";

/** Requirement priority levels ordered from highest (P0) to lowest (P3). */
export const PrioritySchema = z.enum(["P0", "P1", "P2", "P3"]);
export type Priority = z.infer<typeof PrioritySchema>;

/** Computed lifecycle status of a requirement derived from criteria and dependencies. */
export const RequirementStatusSchema = z.enum([
  "todo",
  "in_progress",
  "done",
  "blocked",
]);
export type RequirementStatus = z.infer<typeof RequirementStatusSchema>;

/** Individual checklist item extracted from a requirement's Acceptance Criteria. */
export const AcceptanceCriterionSchema = z.object({
  text: z.string().min(1),
  done: z.boolean(),
});
export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterionSchema>;

/** YAML frontmatter metadata required at the top of `docs/PRD.md`. */
export const FrontmatterSchema = z.object({
  project: z
    .string()
    .min(1, "Frontmatter 'project' must be a non-empty string"),
  version: z
    .string()
    .min(1, "Frontmatter 'version' must be a non-empty string"),
  default_weight: z
    .number({ error: "Frontmatter 'default_weight' must be a number" })
    .positive("Frontmatter 'default_weight' must be positive")
    .default(1),
});
export type Frontmatter = z.infer<typeof FrontmatterSchema>;

/** Validated representation of a single `## [REQ-XXX]` block in `docs/PRD.md`. */
export const ParsedRequirementSchema = z.object({
  code: z.string().regex(/^REQ-\d+$/, "Requirement code must match REQ-XXX"),
  title: z.string().min(1, "Requirement title must be non-empty"),
  weight: z.number().positive("Requirement weight must be positive"),
  priority: PrioritySchema,
  dependsOn: z.array(z.string().regex(/^REQ-\d+$/)).default([]),
  description: z.string().min(1, "Requirement description must be non-empty"),
  acceptanceCriteria: z
    .array(AcceptanceCriterionSchema)
    .min(1, "Requirement must have at least one acceptance criterion"),
  line: z.number().int().positive(),
});
export type ParsedRequirement = z.infer<typeof ParsedRequirementSchema>;

/** Complete parsed and validated output of `docs/PRD.md`. */
export const ParsedPrdSchema = z.object({
  project: z.string().min(1),
  version: z.string().min(1),
  defaultWeight: z.number().positive(),
  requirements: z.array(ParsedRequirementSchema),
});
export type ParsedPrd = z.infer<typeof ParsedPrdSchema>;

/** Normalized open GitHub Issue tracked in `.trackaer/state.json`. */
export const GitHubIssueSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  labels: z.array(z.string()),
  url: z.string().url(),
});
export type GitHubIssue = z.infer<typeof GitHubIssueSchema>;

/** Open GitHub Issues partitioned into bugs and general tasks. */
export const IssuesStateSchema = z.object({
  bugs: z.array(GitHubIssueSchema),
  other: z.array(GitHubIssueSchema),
});
export type IssuesState = z.infer<typeof IssuesStateSchema>;

/** Persisted requirement entry with computed status, blockers, and criteria counts. */
export const StateRequirementSchema = z.object({
  code: z.string(),
  title: z.string(),
  weight: z.number().positive(),
  priority: PrioritySchema,
  status: RequirementStatusSchema,
  dependsOn: z.array(z.string()),
  blockedBy: z.array(z.string()),
  criteriaDone: z.number().int().nonnegative(),
  criteriaTotal: z.number().int().positive(),
  acceptanceCriteria: z.array(AcceptanceCriterionSchema),
});
export type StateRequirement = z.infer<typeof StateRequirementSchema>;

/** Aggregate weighted progress and issue metrics for the project. */
export const StateSummarySchema = z.object({
  completionPercentage: z.number().min(0).max(100),
  totalWeight: z.number().nonnegative(),
  completedWeight: z.number().nonnegative(),
  totalRequirements: z.number().int().nonnegative(),
  completedRequirements: z.number().int().nonnegative(),
  openBugsCount: z.number().int().nonnegative(),
});
export type StateSummary = z.infer<typeof StateSummarySchema>;

/**
 * Canonical `.trackaer/state.json` schema (v1.0).
 * Designed to remain backwards-compatible for downstream UI and LLM evaluators.
 */
export const PrdStateSchema = z.object({
  schemaVersion: z.literal("1.0"),
  project: z.string().min(1),
  version: z.string().min(1),
  updatedAt: z.string(),
  summary: StateSummarySchema,
  requirements: z.array(StateRequirementSchema),
  issues: IssuesStateSchema,
});
export type PrdState = z.infer<typeof PrdStateSchema>;
