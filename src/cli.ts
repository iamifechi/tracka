#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  computePrdState,
  readCachedState,
  writePrdState,
} from "./calculator.js";
import { syncGitHubIssues } from "./github.js";
import { initRepo } from "./init.js";
import { parsePrdMarkdown, PrdParseError } from "./parser.js";
import { renderHtmlPreview, renderStatusMarkdown } from "./renderer.js";

const HELP_TEXT = `tracka - Deterministic PRD & GitHub Issues tracker

Usage:
  tracka <command> [options]

Commands:
  init      Scaffold docs/PRD.md and .github/workflows/tracka.yml
  check     Validate docs/PRD.md schema and exit 1 on errors
  sync      Parse docs/PRD.md, sync GitHub Issues, and write .tracka/state.json + STATUS.md

Options:
  --prd <path>       Path to PRD markdown file (default: docs/PRD.md)
  --html, --preview  Also generate .tracka/preview.html during sync
  --force            Overwrite existing files during init
  -h, --help         Show this help message
  -v, --version      Show CLI version
`;

/** Reads the CLI version from `package.json` relative to the compiled `dist/` entrypoint. */
async function getPackageVersion(): Promise<string> {
  try {
    const pkgPath = new URL("../package.json", import.meta.url);
    const raw = await readFile(pkgPath, "utf8");
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

/** Validates `prdPath` locally and returns exit code `0` on success or `1` on errors. */
async function runCheck(prdPath: string): Promise<number> {
  let content: string;
  try {
    content = await readFile(prdPath, "utf8");
  } catch (err) {
    console.error(
      `Error reading ${prdPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 1;
  }

  try {
    const parsed = parsePrdMarkdown(content);
    console.log(
      `✔ ${prdPath} is valid (${parsed.project} v${parsed.version}, ${parsed.requirements.length} requirements).`,
    );
    return 0;
  } catch (err) {
    if (err instanceof PrdParseError) {
      console.error(`✖ PRD validation failed: ${err.message}`);
    } else {
      console.error(
        `✖ PRD validation failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return 1;
  }
}

/**
 * Parses `prdPath`, syncs open GitHub Issues (falling back to cached issues in
 * `.tracka/state.json` if offline/unauthenticated), and writes state + `STATUS.md`
 * (plus `.tracka/preview.html` when `includeHtml` is `true`).
 */
async function runSync(
  cwd: string,
  prdPath: string,
  includeHtml = false,
): Promise<number> {
  let content: string;
  try {
    content = await readFile(prdPath, "utf8");
  } catch (err) {
    console.error(
      `Error reading ${prdPath}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 1;
  }

  let parsed;
  try {
    parsed = parsePrdMarkdown(content);
  } catch (err) {
    console.error(
      `✖ PRD validation failed: ${err instanceof Error ? err.message : String(err)}`,
    );
    return 1;
  }

  const statePath = path.join(cwd, ".tracka", "state.json");
  const statusPath = path.join(cwd, "STATUS.md");

  // Preserve previously cached issues when running locally without GitHub credentials.
  const cached = await readCachedState(statePath);
  const syncResult = await syncGitHubIssues();
  const issues = syncResult.issues ?? cached?.issues ?? { bugs: [], other: [] };

  const state = computePrdState(parsed, issues);
  await writePrdState(statePath, state);

  const statusMarkdown = renderStatusMarkdown(state);
  await writeFile(statusPath, statusMarkdown, "utf8");

  let previewPath: string | null = null;
  if (includeHtml) {
    previewPath = path.join(cwd, ".tracka", "preview.html");
    const previewHtml = renderHtmlPreview(state);
    await writeFile(previewPath, previewHtml, "utf8");
  }

  console.log(
    `✔ Synced ${state.project} (${state.summary.completionPercentage.toFixed(1)}% complete, ${state.summary.openBugsCount} open bugs).`,
  );
  console.log(`  - Wrote ${path.relative(cwd, statePath)}`);
  console.log(`  - Wrote ${path.relative(cwd, statusPath)}`);
  if (previewPath) {
    console.log(`  - Wrote ${path.relative(cwd, previewPath)}`);
  }
  return 0;
}

/** CLI entrypoint parsing `init`, `check`, and `sync` subcommands via `node:util` `parseArgs`. */
async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: "boolean", short: "h", default: false },
      version: { type: "boolean", short: "v", default: false },
      force: { type: "boolean", default: false },
      html: { type: "boolean", default: false },
      preview: { type: "boolean", default: false },
      prd: { type: "string", default: "docs/PRD.md" },
    },
  });

  if (values.help) {
    console.log(HELP_TEXT);
    return;
  }

  if (values.version) {
    console.log(await getPackageVersion());
    return;
  }

  const command = positionals[0];
  if (!command) {
    console.log(HELP_TEXT);
    process.exitCode = 1;
    return;
  }

  const cwd = process.cwd();
  const prdPath = path.resolve(cwd, values.prd);

  if (command === "init") {
    const result = await initRepo({ cwd, force: values.force });
    for (const file of result.created) {
      console.log(`✔ Created ${file}`);
    }
    for (const file of result.skipped) {
      console.log(
        `• Skipped ${file} (already exists; use --force to overwrite)`,
      );
    }
    return;
  }

  if (command === "check") {
    process.exitCode = await runCheck(prdPath);
    return;
  }

  if (command === "sync") {
    const includeHtml = Boolean(values.html || values.preview);
    process.exitCode = await runSync(cwd, prdPath, includeHtml);
    return;
  }

  console.error(`Unknown command: ${command}\n`);
  console.log(HELP_TEXT);
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
