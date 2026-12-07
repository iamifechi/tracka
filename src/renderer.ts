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

/** Escapes HTML special characters to prevent XSS from PRD or issue text. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Allows only `http:` and `https:` URLs in generated `href` attributes. */
function sanitizeHttpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.href;
    }
  } catch {
    // Fall through to safe fallback
  }
  return "#";
}

const STATUS_LABELS: Record<StateRequirement["status"], string> = {
  done: "Done",
  in_progress: "In Progress",
  blocked: "Blocked",
  todo: "Todo",
};

/** Renders a single issue card for the HTML preview. */
function renderHtmlIssueItem(issue: PrdState["issues"]["bugs"][number]): string {
  const href = escapeHtml(sanitizeHttpUrl(issue.url));
  const labels = issue.labels
    .map((l) => `<span class="badge badge-label">${escapeHtml(l)}</span>`)
    .join("");
  return `<li class="issue-item">
  <a class="issue-link" href="${href}" target="_blank" rel="noopener noreferrer">#${issue.number} ${escapeHtml(issue.title)}</a>
  ${labels ? `<div class="issue-labels">${labels}</div>` : ""}
</li>`;
}

/**
 * Renders a self-contained HTML preview dashboard (`.tracka/preview.html`)
 * from a canonical `PrdState` object.
 */
export function renderHtmlPreview(state: PrdState): string {
  const { summary, requirements, issues } = state;
  const pct = summary.completionPercentage.toFixed(1);
  const utcTime = formatUtcTimestamp(state.updatedAt);

  const sortedReqs = [...requirements].sort((a, b) => {
    const pDiff = PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    if (pDiff !== 0) return pDiff;
    return a.code.localeCompare(b.code);
  });

  const requirementRows = sortedReqs
    .map((req) => {
      const reqPct =
        req.criteriaTotal > 0
          ? Math.round((req.criteriaDone / req.criteriaTotal) * 100)
          : 0;
      const criteriaItems = req.acceptanceCriteria
        .map(
          (c) =>
            `<li class="criterion ${c.done ? "is-done" : "is-pending"}"><span class="check">${c.done ? "&#10003;" : "&#9675;"}</span><span>${escapeHtml(c.text)}</span></li>`,
        )
        .join("");

      const depsHtml =
        req.dependsOn.length > 0
          ? `<span class="meta-chip">Depends on: ${req.dependsOn.map((d) => escapeHtml(d)).join(", ")}</span>`
          : "";
      const blockedHtml =
        req.blockedBy.length > 0
          ? `<span class="meta-chip meta-blocked">Waiting on: ${req.blockedBy.map((d) => escapeHtml(d)).join(", ")}</span>`
          : "";

      return `<article class="req-card" data-status="${req.status}" data-search="${escapeHtml(`${req.code} ${req.title}`.toLowerCase())}">
  <div class="req-header">
    <div class="req-title-group">
      <span class="badge badge-priority priority-${req.priority.toLowerCase()}">${escapeHtml(req.priority)}</span>
      <code class="req-code">${escapeHtml(req.code)}</code>
      <h3 class="req-title">${escapeHtml(req.title)}</h3>
    </div>
    <div class="req-badges">
      <span class="meta-chip">Weight ${req.weight}</span>
      <span class="badge badge-status status-${req.status}">${STATUS_LABELS[req.status]}</span>
    </div>
  </div>
  <div class="req-progress-row">
    <div class="mini-bar" aria-label="${req.criteriaDone} of ${req.criteriaTotal} criteria done">
      <div class="mini-bar-fill" style="width: ${reqPct}%"></div>
    </div>
    <span class="req-count">${req.criteriaDone}/${req.criteriaTotal} (${reqPct}%)</span>
    ${depsHtml}
    ${blockedHtml}
  </div>
  <ul class="criteria-list">${criteriaItems}</ul>
</article>`;
    })
    .join("\n");

  const bugsHtml =
    issues.bugs.length > 0
      ? `<ul class="issue-list">${issues.bugs.map(renderHtmlIssueItem).join("\n")}</ul>`
      : `<p class="empty-note">No open bugs reported.</p>`;

  const otherIssuesHtml =
    issues.other.length > 0
      ? `<ul class="issue-list">${issues.other.map(renderHtmlIssueItem).join("\n")}</ul>`
      : `<p class="empty-note">No other open issues.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(state.project)} — tracka Preview</title>
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-muted: #f1f5f9;
      --border: #e2e8f0;
      --text: #0f172a;
      --text-muted: #475569;
      --accent: #4f46e5;
      --done: #16a34a;
      --done-bg: #dcfce7;
      --progress: #0284c7;
      --progress-bg: #e0f2fe;
      --blocked: #dc2626;
      --blocked-bg: #fee2e2;
      --todo: #64748b;
      --todo-bg: #f1f5f9;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0b1120;
        --surface: #111827;
        --surface-muted: #1e293b;
        --border: #1f2937;
        --text: #f8fafc;
        --text-muted: #94a3b8;
        --accent: #818cf8;
        --done: #4ade80;
        --done-bg: rgba(22, 163, 74, 0.18);
        --progress: #38bdf8;
        --progress-bg: rgba(2, 132, 199, 0.18);
        --blocked: #f87171;
        --blocked-bg: rgba(220, 38, 38, 0.18);
        --todo: #94a3b8;
        --todo-bg: #1e293b;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.5;
    }
    .container { max-width: 1040px; margin: 0 auto; padding: 2rem 1.25rem 4rem; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.75rem; margin-bottom: 1.5rem; }
    h1 { margin: 0; font-size: 1.75rem; letter-spacing: -0.02em; }
    .subtitle { color: var(--text-muted); font-size: 0.9rem; }
    .summary-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1rem; margin-bottom: 1.5rem; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 1rem 1.25rem; }
    .card-label { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.04em; color: var(--text-muted); margin-bottom: 0.25rem; }
    .card-value { font-size: 1.65rem; font-weight: 700; }
    .card-sub { font-size: 0.85rem; color: var(--text-muted); margin-top: 0.25rem; }
    .bar-track { width: 100%; height: 10px; background: var(--surface-muted); border-radius: 999px; overflow: hidden; margin-top: 0.6rem; }
    .bar-fill { height: 100%; background: var(--accent); border-radius: 999px; }
    .controls { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; justify-content: space-between; margin: 1.75rem 0 1rem; }
    .filter-group { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .filter-btn {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text-muted);
      padding: 0.35rem 0.75rem;
      border-radius: 999px;
      font-size: 0.85rem;
      cursor: pointer;
    }
    .filter-btn.active { background: var(--accent); color: #ffffff; border-color: var(--accent); }
    .search-input {
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      padding: 0.4rem 0.75rem;
      border-radius: 8px;
      font-size: 0.875rem;
      min-width: 220px;
    }
    .req-list { display: flex; flex-direction: column; gap: 0.9rem; }
    .req-card { background: var(--surface); border: 1px solid var(--border); border-radius: 12px; padding: 1rem 1.25rem; }
    .req-card.hidden { display: none; }
    .req-header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.6rem; }
    .req-title-group { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
    .req-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 600; font-size: 0.9rem; }
    .req-title { margin: 0; font-size: 1.05rem; font-weight: 600; }
    .req-badges { display: flex; align-items: center; gap: 0.45rem; }
    .badge { display: inline-flex; align-items: center; padding: 0.15rem 0.55rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; }
    .badge-priority { background: var(--surface-muted); color: var(--text); }
    .priority-p0 { background: var(--blocked-bg); color: var(--blocked); }
    .priority-p1 { background: var(--progress-bg); color: var(--progress); }
    .status-done { background: var(--done-bg); color: var(--done); }
    .status-in_progress { background: var(--progress-bg); color: var(--progress); }
    .status-blocked { background: var(--blocked-bg); color: var(--blocked); }
    .status-todo { background: var(--todo-bg); color: var(--todo); }
    .req-progress-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.65rem; margin: 0.7rem 0; }
    .mini-bar { width: 120px; height: 7px; background: var(--surface-muted); border-radius: 999px; overflow: hidden; }
    .mini-bar-fill { height: 100%; background: var(--done); }
    .req-count { font-size: 0.82rem; color: var(--text-muted); }
    .meta-chip { font-size: 0.78rem; color: var(--text-muted); background: var(--surface-muted); padding: 0.15rem 0.5rem; border-radius: 6px; }
    .meta-blocked { background: var(--blocked-bg); color: var(--blocked); }
    .criteria-list { list-style: none; padding: 0; margin: 0.5rem 0 0; display: flex; flex-direction: column; gap: 0.3rem; }
    .criterion { display: flex; gap: 0.5rem; font-size: 0.9rem; }
    .criterion.is-done { color: var(--text-muted); }
    .criterion .check { font-weight: 700; width: 1rem; text-align: center; }
    .criterion.is-done .check { color: var(--done); }
    .issues-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1rem; margin-top: 2rem; }
    .issue-list { list-style: none; padding: 0; margin: 0.5rem 0 0; display: flex; flex-direction: column; gap: 0.6rem; }
    .issue-item { display: flex; flex-direction: column; gap: 0.25rem; padding-bottom: 0.55rem; border-bottom: 1px solid var(--border); }
    .issue-item:last-child { border-bottom: none; padding-bottom: 0; }
    .issue-link { color: var(--accent); text-decoration: none; font-weight: 500; }
    .issue-link:hover { text-decoration: underline; }
    .issue-labels { display: flex; flex-wrap: wrap; gap: 0.3rem; }
    .badge-label { background: var(--surface-muted); color: var(--text-muted); font-weight: 500; }
    .empty-note { color: var(--text-muted); font-style: italic; margin: 0.5rem 0 0; }
    h2 { font-size: 1.2rem; margin: 0 0 0.75rem; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>${escapeHtml(state.project)}</h1>
      <div class="subtitle">Version <code>${escapeHtml(state.version)}</code> &middot; Schema v${escapeHtml(state.schemaVersion)} &middot; Last synced ${escapeHtml(utcTime)}</div>
    </header>

    <section class="summary-grid">
      <div class="card">
        <div class="card-label">Weighted Completion</div>
        <div class="card-value">${pct}%</div>
        <div class="bar-track"><div class="bar-fill" style="width: ${Math.max(0, Math.min(100, summary.completionPercentage))}%"></div></div>
        <div class="card-sub">${summary.completedWeight} / ${summary.totalWeight} weight</div>
      </div>
      <div class="card">
        <div class="card-label">Requirements Done</div>
        <div class="card-value">${summary.completedRequirements} / ${summary.totalRequirements}</div>
        <div class="card-sub">${summary.totalRequirements - summary.completedRequirements} remaining</div>
      </div>
      <div class="card">
        <div class="card-label">Open Bugs</div>
        <div class="card-value">${summary.openBugsCount}</div>
        <div class="card-sub">${issues.other.length} other open issue${issues.other.length === 1 ? "" : "s"}</div>
      </div>
    </section>

    <div class="controls">
      <div class="filter-group" role="group" aria-label="Filter requirements by status">
        <button class="filter-btn active" data-filter="all" type="button">All (${requirements.length})</button>
        <button class="filter-btn" data-filter="todo" type="button">Todo</button>
        <button class="filter-btn" data-filter="in_progress" type="button">In Progress</button>
        <button class="filter-btn" data-filter="blocked" type="button">Blocked</button>
        <button class="filter-btn" data-filter="done" type="button">Done</button>
      </div>
      <input id="req-search" class="search-input" type="search" placeholder="Filter by REQ ID or title..." aria-label="Filter requirements" />
    </div>

    <section class="req-list" id="req-list">
      ${requirementRows}
    </section>

    <section class="issues-grid">
      <div class="card">
        <h2>Open Bugs (${issues.bugs.length})</h2>
        ${bugsHtml}
      </div>
      <div class="card">
        <h2>Other Open Issues (${issues.other.length})</h2>
        ${otherIssuesHtml}
      </div>
    </section>
  </div>
  <script>
    (function () {
      var activeFilter = "all";
      var searchInput = document.getElementById("req-search");
      var buttons = document.querySelectorAll(".filter-btn");
      var cards = document.querySelectorAll(".req-card");

      function applyFilters() {
        var query = (searchInput && searchInput.value ? searchInput.value : "").trim().toLowerCase();
        cards.forEach(function (card) {
          var status = card.getAttribute("data-status");
          var haystack = card.getAttribute("data-search") || "";
          var matchesStatus = activeFilter === "all" || status === activeFilter;
          var matchesQuery = !query || haystack.indexOf(query) !== -1;
          card.classList.toggle("hidden", !(matchesStatus && matchesQuery));
        });
      }

      buttons.forEach(function (btn) {
        btn.addEventListener("click", function () {
          activeFilter = btn.getAttribute("data-filter") || "all";
          buttons.forEach(function (b) { b.classList.toggle("active", b === btn); });
          applyFilters();
        });
      });

      if (searchInput) {
        searchInput.addEventListener("input", applyFilters);
      }
    })();
  </script>
</body>
</html>
`;
}
