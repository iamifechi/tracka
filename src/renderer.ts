import type { PrdState, Priority, StateRequirement } from "./types.js";

/** Sort weight for requirement priorities so P0 appears before P1, P2, and P3. */
const PRIORITY_ORDER: Record<Priority, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
  P3: 3,
};

/** Renders a fixed-width ASCII progress bar for a 0–100 percentage. */
export function renderProgressBar(percentage: number, width = 20): string {
  const clamped = Math.max(0, Math.min(100, percentage));
  const filled = Math.round((clamped / 100) * width);
  const empty = Math.max(0, width - filled);
  return `[${"█".repeat(filled)}${"░".repeat(empty)}]`;
}

/** Formats an ISO timestamp as `YYYY-MM-DD HH:MM:SS UTC`, falling back to the raw string if invalid. */
function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
}

/** Formats an incomplete requirement's status badge, listing blocking IDs when blocked. */
function formatRequirementStatus(req: StateRequirement): string {
  if (req.status === "blocked") {
    return `🚫 BLOCKED (waiting on ${req.blockedBy.join(", ")})`;
  }
  if (req.status === "in_progress") {
    return "🚧 In Progress";
  }
  return "⬜ Todo";
}

/**
 * Renders the human-readable `STATUS.md` dashboard from a canonical `PrdState` object.
 * Incomplete requirements are sorted by priority (`P0` -> `P3`), then by code.
 */
export function renderStatusMarkdown(state: PrdState): string {
  const { summary, requirements, issues } = state;
  const pct = summary.completionPercentage.toFixed(1);
  const bar = renderProgressBar(summary.completionPercentage, 24);
  const utcTime = formatUtcTimestamp(state.updatedAt);

  const lines: string[] = [
    `# ${state.project} — Project Status`,
    "",
    `> **Version:** \`${state.version}\` | **Last Synced:** ${utcTime}`,
    "",
    "## Progress Overview",
    "",
    "```text",
    `${bar} ${pct}% (${summary.completedWeight}/${summary.totalWeight} weight)`,
    "```",
    "",
    `- **Completion:** **${pct}%** (${summary.completedRequirements}/${summary.totalRequirements} requirements done)`,
    `- **Open Bugs:** ${summary.openBugsCount}`,
    "",
  ];

  const incomplete = requirements
    .filter((r) => r.status !== "done")
    .sort((a, b) => {
      const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
      if (pDiff !== 0) return pDiff;
      return a.code.localeCompare(b.code);
    });

  lines.push("## Remaining Requirements", "");
  if (incomplete.length === 0) {
    lines.push("_All requirements are complete!_", "");
  } else {
    lines.push(
      "| Priority | Code | Requirement | Weight | Progress | Status |",
      "| :--- | :--- | :--- | :---: | :---: | :--- |"
    );
    for (const req of incomplete) {
      lines.push(
        `| \`${req.priority}\` | **${req.code}** | ${req.title} | ${req.weight} | ${req.criteriaDone}/${req.criteriaTotal} | ${formatRequirementStatus(req)} |`
      );
    }
    lines.push("");
  }

  lines.push("## Open Bugs", "");
  if (issues.bugs.length === 0) {
    lines.push("_No open bugs reported._", "");
  } else {
    for (const bug of issues.bugs) {
      const labelBadges =
        bug.labels.length > 0
          ? " " + bug.labels.map((l) => `\`${l}\``).join(" ")
          : "";
      lines.push(`- [#${bug.number}](${bug.url}) ${bug.title}${labelBadges}`);
    }
    lines.push("");
  }

  if (issues.other.length > 0) {
    lines.push("## Other Open Issues", "");
    for (const issue of issues.other) {
      const labelBadges =
        issue.labels.length > 0
          ? " " + issue.labels.map((l) => `\`${l}\``).join(" ")
          : "";
      lines.push(`- [#${issue.number}](${issue.url}) ${issue.title}${labelBadges}`);
    }
    lines.push("");
  }

  const completed = requirements.filter((r) => r.status === "done");
  lines.push("## Completed Requirements", "");
  if (completed.length === 0) {
    lines.push("_No requirements completed yet._", "");
  } else {
    lines.push(
      "<details>",
      `<summary>View ${completed.length} completed requirement${completed.length === 1 ? "" : "s"}</summary>`,
      ""
    );
    for (const req of completed) {
      lines.push(
        `- [x] **${req.code}** (\`${req.priority}\`, weight ${req.weight}): ${req.title} (${req.criteriaDone}/${req.criteriaTotal})`
      );
    }
    lines.push("", "</details>", "");
  }

  return lines.join("\n");
}
