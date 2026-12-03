# tracka

A zero-server, zero-LLM deterministic CLI and GitHub Action that parses `docs/PRD.md`, syncs open GitHub Issues, computes weighted completion progress, and generates `.trackaer/state.json` and `STATUS.md`.

## Key Features

- **Zero Heavy Frameworks:** Built on Node.js 22+ native `fetch`, `node:fs/promises`, `node:path`, and `node:util` (`parseArgs`), with only `gray-matter` and `zod` as runtime dependencies.
- **Strict PRD Validation:** Parses YAML frontmatter and `## [REQ-XXX]` sections using Zod schemas, throwing actionable errors with requirement codes and line numbers.
- **Secure by Default:** Disables `gray-matter` JavaScript frontmatter engines (`---js` / `---javascript`) to prevent arbitrary code execution.
- **GitHub Issues Sync:** Fetches open issues via the GitHub REST API, filters out pull requests, and separates `bug`-labeled issues from general tasks.
- **Offline & Local Friendly:** Gracefully skips GitHub API sync with a warning when `GITHUB_TOKEN` or `GITHUB_REPOSITORY` is unset, preserving previously cached issues in `.trackaer/state.json`.
- **Deterministic Outputs:** Sorts all arrays (`requirements`, `dependsOn`, `blockedBy`, `issues`, `labels`) and rounds floating-point weights so repeated runs on unchanged inputs produce clean diffs.

## Requirements

- **Node.js** `>=22.0.0`

## Installation & Build

```bash
npm install
npm run build
```

You can run the compiled CLI directly via `node dist/cli.js` or link/invoke it via `npx tracka`.

## CLI Usage

```text
tracka <command> [options]
```

### Commands

| Command | Description                                                                                        |
| :------ | :------------------------------------------------------------------------------------------------- |
| `init`  | Scaffolds `docs/PRD.md` and `.github/workflows/trackaer.yml` without overwriting existing files.   |
| `check` | Validates `docs/PRD.md` against the Zod schema and exits with code `1` on errors.                  |
| `sync`  | Parses `docs/PRD.md`, syncs open GitHub Issues, and writes `.trackaer/state.json` and `STATUS.md`. |

### Options

| Flag            | Description                                                     |
| :-------------- | :-------------------------------------------------------------- |
| `--prd <path>`  | Path to the PRD markdown file (default: `docs/PRD.md`).         |
| `--force`       | Overwrite existing template/workflow files when running `init`. |
| `-h, --help`    | Show help message.                                              |
| `-v, --version` | Show CLI version.                                               |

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

### `.trackaer/state.json`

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

## GitHub Actions Integration

Run `tracka init` to scaffold `.github/workflows/trackaer.yml`, which triggers `tracka sync` on pushes to `docs/PRD.md`, `issues` events, and manual `workflow_dispatch`, using `GITHUB_TOKEN` and `GITHUB_REPOSITORY` to commit updated `.trackaer/state.json` and `STATUS.md` files.

## Development & Testing

```bash
npm run build   # Compile TypeScript to dist/
npm test        # Run unit tests with Node's built-in node:test runner
```
