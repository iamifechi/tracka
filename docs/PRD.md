---
project: "prd-track"
version: "0.1.0"
default_weight: 3
---

# Milestone 1: Deterministic CLI & State Engine (Stage 1)

## [REQ-001] Project Scaffolding & CLI Entrypoint

- **Weight:** 2
- **Priority:** P0
- **Depends On:** None
- **Description:** Set up a minimal TypeScript ESM Node.js CLI package executable via `npx` or local bin with `init`, `check`, and `sync` subcommands.
- **Acceptance Criteria:**
  - [x] `package.json` configured with `"type": "module"`, TypeScript build script, and `"bin": { "prd-track": "./dist/cli.js" }`
  - [x] Zero heavy runtime frameworks; only lightweight dependencies (`gray-matter`, `zod`) and native Node 22 `fetch` / `fs`
  - [x] Running `prd-track --help` outputs available commands (`init`, `check`, `sync`) and flags

## [REQ-002] Deterministic Markdown PRD Parser

- **Weight:** 5
- **Priority:** P0
- **Depends On:** REQ-001
- **Description:** Parse `docs/PRD.md` into a strictly validated JSON structure using YAML frontmatter and `[REQ-XXX]` sections.
- **Acceptance Criteria:**
  - [x] Extracts `project`, `version`, and `default_weight` from YAML frontmatter (with JS engine disabled for security)
  - [x] Parses every `## [REQ-XXX]` block for `Weight`, `Priority`, `Depends On`, `Description`, and `- [ ]` / `- [x]` acceptance criteria
  - [x] Validates parsed output with Zod and throws actionable line/code errors on malformed requirements
  - [x] `prd-track check` validates `docs/PRD.md` locally and exits with code `1` on schema errors

## [REQ-003] GitHub Issues & PR Bug Sync

- **Weight:** 3
- **Priority:** P0
- **Depends On:** REQ-001
- **Description:** Fetch open issues from the GitHub REST API using `GITHUB_TOKEN` and classify bugs vs. general tasks without requiring external SDKs.
- **Acceptance Criteria:**
  - [x] Uses native `fetch` against `https://api.github.com/repos/{owner}/{repo}/issues?state=open`
  - [x] Filters out pull requests (items containing `pull_request` key) so only actual issues are tracked
  - [x] Separates issues labeled `bug` from general open issues and extracts issue number, title, labels, and HTML URL
  - [x] Gracefully skips API sync with a warning when run locally without `GITHUB_TOKEN` or `GITHUB_REPOSITORY` env vars

## [REQ-004] Canonical State & Weighted Progress Calculator

- **Weight:** 3
- **Priority:** P0
- **Depends On:** REQ-002, REQ-003
- **Description:** Compute weighted project completion percentage and persist deterministic state to `.prd-tracker/state.json`.
- **Acceptance Criteria:**
  - [x] Calculates per-requirement completion ratio (`completed_criteria / total_criteria`) multiplied by requirement `weight`
  - [x] Computes overall weighted completion percentage rounded to one decimal place
  - [x] Flags requirements as `blocked` if any ID in `Depends On` is not 100% complete
  - [x] Writes deterministic, pretty-printed JSON to `.prd-tracker/state.json` (designed to support future UI and LLM extensions)

## [REQ-005] Markdown Dashboard Generator (`STATUS.md`)

- **Weight:** 3
- **Priority:** P1
- **Depends On:** REQ-004
- **Description:** Render a clean, human-readable `STATUS.md` file in the repository root from `.prd-tracker/state.json`.
- **Acceptance Criteria:**
  - [x] Displays an ASCII progress bar, overall completion percentage, open bug count, and UTC timestamp
  - [x] Lists remaining incomplete requirements sorted by priority (`P0` -> `P1` -> `P2`) with blocker status noted
  - [x] Lists open bugs from GitHub Issues with clickable issue numbers and labels
  - [x] Lists recently completed requirements in a collapsible `<details>` block

## [REQ-006] Repo Initializer (`prd-track init`)

- **Weight:** 2
- **Priority:** P1
- **Depends On:** REQ-001
- **Description:** Scaffold the starter `docs/PRD.md` template and GitHub Actions workflow into any repository without overwriting existing user files.
- **Acceptance Criteria:**
  - [x] Creates `docs/PRD.md` with the standard template if it does not already exist
  - [x] Creates `.github/workflows/prd-tracker.yml` configured to run `prd-track sync` on pushes to `docs/PRD.md` and `issues` events
  - [x] Supports `--force` flag to overwrite existing template/workflow files
