import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  PrdStateSchema,
  type IssuesState,
  type ParsedPrd,
  type PrdState,
  type RequirementStatus,
  type StateRequirement,
} from "./types.js";

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function computePrdState(
  prd: ParsedPrd,
  issues: IssuesState,
  updatedAt: string = new Date().toISOString()
): PrdState {
  // First pass: determine which requirements are 100% complete
  const isCompleteMap = new Map<string, boolean>();
  for (const req of prd.requirements) {
    const total = req.acceptanceCriteria.length;
    const done = req.acceptanceCriteria.filter((c) => c.done).length;
    isCompleteMap.set(req.code, total > 0 && done === total);
  }

  let totalWeight = 0;
  let completedWeightRaw = 0;
  let completedRequirements = 0;

  const requirements: StateRequirement[] = prd.requirements.map((req) => {
    const criteriaTotal = req.acceptanceCriteria.length;
    const criteriaDone = req.acceptanceCriteria.filter((c) => c.done).length;
    const ratio = criteriaTotal > 0 ? criteriaDone / criteriaTotal : 0;

    totalWeight += req.weight;
    completedWeightRaw += ratio * req.weight;

    const dependsOn = [...req.dependsOn].sort((a, b) => a.localeCompare(b));
    const blockedBy = dependsOn.filter((dep) => !isCompleteMap.get(dep));

    let status: RequirementStatus;
    if (criteriaTotal > 0 && criteriaDone === criteriaTotal) {
      status = "done";
      completedRequirements += 1;
    } else if (blockedBy.length > 0) {
      status = "blocked";
    } else if (criteriaDone > 0) {
      status = "in_progress";
    } else {
      status = "todo";
    }

    return {
      code: req.code,
      title: req.title,
      weight: req.weight,
      priority: req.priority,
      status,
      dependsOn,
      blockedBy,
      criteriaDone,
      criteriaTotal,
      acceptanceCriteria: req.acceptanceCriteria.map((c) => ({
        text: c.text,
        done: c.done,
      })),
    };
  });

  requirements.sort((a, b) => a.code.localeCompare(b.code));

  const sortedIssues: IssuesState = {
    bugs: [...issues.bugs]
      .map((i) => ({ ...i, labels: [...i.labels].sort((a, b) => a.localeCompare(b)) }))
      .sort((a, b) => a.number - b.number),
    other: [...issues.other]
      .map((i) => ({ ...i, labels: [...i.labels].sort((a, b) => a.localeCompare(b)) }))
      .sort((a, b) => a.number - b.number),
  };

  const completionPercentage =
    totalWeight > 0 ? roundTo((completedWeightRaw / totalWeight) * 100, 1) : 0;

  return PrdStateSchema.parse({
    schemaVersion: "1.0",
    project: prd.project,
    version: prd.version,
    updatedAt,
    summary: {
      completionPercentage,
      totalWeight: roundTo(totalWeight, 3),
      completedWeight: roundTo(completedWeightRaw, 3),
      totalRequirements: requirements.length,
      completedRequirements,
      openBugsCount: sortedIssues.bugs.length,
    },
    requirements,
    issues: sortedIssues,
  });
}

export async function readCachedState(
  statePath: string
): Promise<PrdState | null> {
  try {
    const raw = await readFile(statePath, "utf8");
    const parsed = JSON.parse(raw);
    const result = PrdStateSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export async function writePrdState(
  statePath: string,
  state: PrdState
): Promise<void> {
  await mkdir(path.dirname(statePath), { recursive: true });
  const json = JSON.stringify(state, null, 2) + "\n";
  await writeFile(statePath, json, "utf8");
}
