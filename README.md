# tracka

A zero-server, zero-LLM deterministic CLI and GitHub Action that parses `docs/PRD.md`, syncs open GitHub Issues, computes weighted completion progress, and generates `.tracka/state.json`, `STATUS.md`, and an optional HTML preview.

## Who Is This For?

- **Vibe Coders & Multi-Project Builders:** If you are shipping multiple projects at once and want a fast, zero-setup way to see what is done, what is blocked, and what is next across every repo—just run `tracka sync --preview` in any project folder.
- **Software Teams:** If you want a lightweight, Git-native way to track PRD requirements, dependency blockers, and open GitHub bugs over time in `STATUS.md` and `.tracka/preview.html`—without setting up external dashboards, databases, or heavy project management tools.

## Key Features

- **Zero Heavy Frameworks:** Built on Node.js 22+ native `fetch`, `node:fs/promises`, `node:path`, and `node:util` (`parseArgs`), with only `gray-matter` and `zod` as runtime dependencies.
- **Strict PRD Validation:** Parses YAML frontmatter and `## [REQ-XXX]` sections using Zod schemas, throwing actionable errors with requirement codes and line numbers.
- **Secure by Default:** Disables `gray-matter` JavaScript frontmatter engines (`---js` / `---javascript`) to prevent arbitrary code execution.
- **GitHub Issues Sync:** Fetches open issues via the GitHub REST API, filters out pull requests, and separates `bug`-labeled issues from general tasks.
- **Offline & Local Friendly:** Gracefully skips GitHub API sync with a warning when `GITHUB_TOKEN` or `GITHUB_REPOSITORY` is unset, preserving previously cached issues in `.tracka/state.json`.
- **Deterministic Outputs:** Sorts all arrays (`requirements`, `dependsOn`, `blockedBy`, `issues`, `labels`) and rounds floating-point weights so repeated runs on unchanged inputs produce clean diffs.

## Requirements

- **Node.js** `>=22.0.0`

## Installation

Install `tracka` globally so you can run it across all your projects:

```bash
npm install -g @iamifechi/tracka
```

Verify the installation:

```bash
tracka --version
```

You can also run it without installing globally via `npx @iamifechi/tracka <command>`, or build from source for local development (see [Development & Testing](#development--testing)).

## CLI Usage

```text
tracka <command> [options]
```

### Commands

| Command | Description                                                                                      |
| :------ | :----------------------------------------------------------------------------------------------- |
| `init`  | Scaffolds `docs/PRD.md` and `.github/workflows/tracka.yml` without overwriting existing files.   |
| `check` | Validates `docs/PRD.md` against the Zod schema and exits with code `1` on errors.                |
| `sync`  | Parses `docs/PRD.md`, syncs open GitHub Issues, and writes `.tracka/state.json` and `STATUS.md`. |

### Options

| Flag                | Description                                                               |
| :------------------ | :------------------------------------------------------------------------ |
| `--prd <path>`      | Path to the PRD markdown file (default: `docs/PRD.md`).                   |
| `--html`, `--preview` | Also generate a self-contained HTML preview at `.tracka/preview.html`. |
| `--force`           | Overwrite existing template/workflow files when running `init`.           |
| `-h, --help`        | Show help message.                                                        |
| `-v, --version`     | Show CLI version.                                                         |

## PRD Format (`docs/PRD.md`)

`docs/PRD.md` uses YAML frontmatter followed by `## [REQ-XXX]` requirement sections:

```markdown
---
project: "my-project"
version: "0.1.0"
default_weight: 3
---

## [REQ-001] Project Setup

- **Weight:** 2
- **Priority:** P0
- **Depends On:** None
- **Description:** Initialize the repository structure and core tooling.
- **Acceptance Criteria:**
  - [x] Repository initialized with build and test scripts
  - [ ] CI workflow configured
```

- **`Weight`**: Positive number (defaults to `default_weight` from frontmatter if omitted).
- **`Priority`**: `P0`, `P1`, `P2`, or `P3`.
- **`Depends On`**: `None` (or `-`), or a comma-separated list of `REQ-XXX` IDs. Requirements are marked `blocked` until all dependencies reach 100% completion.
- **`Acceptance Criteria`**: Markdown checklist items (`- [ ]` / `- [x]`).

## Outputs

### `.tracka/state.json`

Canonical machine-readable state (`schemaVersion: "1.0"`):

- `project`, `version`, `updatedAt` (ISO-8601 UTC timestamp)
- `summary`: `{ completionPercentage, totalWeight, completedWeight, totalRequirements, completedRequirements, openBugsCount }`
- `requirements`: array of `{ code, title, weight, priority, status, dependsOn, blockedBy, criteriaDone, criteriaTotal, acceptanceCriteria }`
- `issues`: `{ bugs, other }` where each issue contains `{ number, title, labels, url }`

### `STATUS.md`

Human-readable Markdown dashboard generated in the repository root containing:

- ASCII progress bar, overall weighted completion percentage (rounded to 1 decimal place), open bug count, and UTC timestamp
- Incomplete requirements table sorted by priority (`P0` → `P1` → `P2` → `P3`) with blocker status noted
- Open bugs from GitHub Issues with clickable issue numbers and labels
- Collapsible `<details>` block listing completed requirements

### `.tracka/preview.html` (optional, via `--html` or `--preview`)

Self-contained, offline-friendly HTML dashboard generated from the `state.json` data when running `tracka sync --html` (or `tracka sync --preview`):

- Summary cards for weighted completion, completed requirements, and open bugs
- Interactive status filters (`All`, `Todo`, `In Progress`, `Blocked`, `Done`) and search by `REQ-XXX` code or title
- Per-requirement progress bars, dependency/blocker badges, and acceptance criteria checklists
- Clickable Open Bugs and Other Open Issues panels

## GitHub Actions Integration

Run `tracka init` to scaffold `.github/workflows/tracka.yml`, which triggers `tracka sync` on pushes to `docs/PRD.md`, `issues` events, and manual `workflow_dispatch`, using `GITHUB_TOKEN` and `GITHUB_REPOSITORY` to commit updated `.tracka/state.json` and `STATUS.md` files.

## Development & Testing

```bash
npm install     # Install dependencies
npm run build   # Compile TypeScript to dist/
npm test        # Run unit tests with Node's built-in node:test runner
```

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](./CONTRIBUTING.md) for local setup, project structure, and pull request guidelines.
