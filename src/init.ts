import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/** Starter `docs/PRD.md` template written by `prd-track init`. */
export const STARTER_PRD_TEMPLATE = `---
project: "my-project"
version: "0.1.0"
default_weight: 3
---

# Milestone 1: Initial Release

## [REQ-001] Project Setup

- **Weight:** 2
- **Priority:** P0
- **Depends On:** None
- **Description:** Initialize the repository structure and core tooling.
- **Acceptance Criteria:**
  - [ ] Repository initialized with build and test scripts
  - [ ] CI workflow configured

## [REQ-002] Core Feature

- **Weight:** 3
- **Priority:** P1
- **Depends On:** REQ-001
- **Description:** Implement the primary user-facing feature.
- **Acceptance Criteria:**
  - [ ] Core logic implemented
  - [ ] Unit tests passing
`;

/** Starter GitHub Actions workflow written to `.github/workflows/prd-tracker.yml` by `prd-track init`. */
export const STARTER_WORKFLOW_TEMPLATE = `name: PRD Tracker

on:
  push:
    branches:
      - main
    paths:
      - "docs/PRD.md"
  issues:
    types: [opened, edited, closed, reopened, labeled, unlabeled]
  workflow_dispatch:

permissions:
  contents: write
  issues: read

jobs:
  sync:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Sync PRD & GitHub Issues
        env:
          GITHUB_TOKEN: \${{ secrets.GITHUB_TOKEN }}
          GITHUB_REPOSITORY: \${{ github.repository }}
        run: npx --yes prd-track sync

      - name: Commit updated status
        run: |
          git config user.name "github-actions[bot]"
          git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
          git add .prd-tracker/state.json STATUS.md
          if ! git diff --cached --quiet; then
            git commit -m "chore: update PRD status [skip ci]"
            git push
          fi
`;

/** Returns `true` if `filePath` exists and is accessible. */
async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

/** Options for `initRepo`. */
export interface InitOptions {
  cwd?: string;
  force?: boolean;
}

/** Lists of relative file paths created or skipped during `initRepo`. */
export interface InitResult {
  created: string[];
  skipped: string[];
}

/** Writes `content` to `fullPath` unless it already exists and `force` is `false`. */
async function writeIfAllowed(
  fullPath: string,
  relPath: string,
  content: string,
  force: boolean,
  result: InitResult
): Promise<void> {
  const exists = await fileExists(fullPath);
  if (exists && !force) {
    result.skipped.push(relPath);
    return;
  }
  await mkdir(path.dirname(fullPath), { recursive: true });
  await writeFile(fullPath, content, "utf8");
  result.created.push(relPath);
}

/**
 * Scaffolds `docs/PRD.md` and `.github/workflows/prd-tracker.yml` into `cwd`.
 * Existing files are preserved unless `force` is `true`.
 */
export async function initRepo(options: InitOptions = {}): Promise<InitResult> {
  const cwd = options.cwd ?? process.cwd();
  const force = options.force ?? false;
  const result: InitResult = { created: [], skipped: [] };

  await writeIfAllowed(
    path.join(cwd, "docs", "PRD.md"),
    "docs/PRD.md",
    STARTER_PRD_TEMPLATE,
    force,
    result
  );

  await writeIfAllowed(
    path.join(cwd, ".github", "workflows", "prd-tracker.yml"),
    ".github/workflows/prd-tracker.yml",
    STARTER_WORKFLOW_TEMPLATE,
    force,
    result
  );

  return result;
}
