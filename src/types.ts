import { z } from "zod";

export const PrioritySchema = z.enum(["P0", "P1", "P2", "P3"]);
export type Priority = z.infer<typeof PrioritySchema>;

export const RequirementStatusSchema = z.enum([
  "todo",
  "in_progress",
  "done",
  "blocked",
]);
export type RequirementStatus = z.infer<typeof RequirementStatusSchema>;

export const AcceptanceCriterionSchema = z.object({
  text: z.string().min(1),
  done: z.boolean(),
});
export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterionSchema>;

export const FrontmatterSchema = z.object({
  project: z.string().min(1, "Frontmatter 'project' must be a non-empty string"),
  version: z.string().min(1, "Frontmatter 'version' must be a non-empty string"),
  default_weight: z
    .number({ invalid_type_error: "Frontmatter 'default_weight' must be a number" })
    .positive("Frontmatter 'default_weight' must be positive")
    .default(1),
});
export type Frontmatter = z.infer<typeof FrontmatterSchema>;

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

export const ParsedPrdSchema = z.object({
  project: z.string().min(1),
  version: z.string().min(1),
  defaultWeight: z.number().positive(),
  requirements: z.array(ParsedRequirementSchema),
});
export type ParsedPrd = z.infer<typeof ParsedPrdSchema>;

export const GitHubIssueSchema = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  labels: z.array(z.string()),
  url: z.string().url(),
});
export type GitHubIssue = z.infer<typeof GitHubIssueSchema>;

export const IssuesStateSchema = z.object({
  bugs: z.array(GitHubIssueSchema),
  other: z.array(GitHubIssueSchema),
});
export type IssuesState = z.infer<typeof IssuesStateSchema>;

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

export const StateSummarySchema = z.object({
  completionPercentage: z.number().min(0).max(100),
  totalWeight: z.number().nonnegative(),
  completedWeight: z.number().nonnegative(),
  totalRequirements: z.number().int().nonnegative(),
  completedRequirements: z.number().int().nonnegative(),
  openBugsCount: z.number().int().nonnegative(),
});
export type StateSummary = z.infer<typeof StateSummarySchema>;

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
