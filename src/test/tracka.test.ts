/**
 * Unit tests for Stage 1 of `tracka` (`REQ-002` through `REQ-006`)
 * using Node.js's built-in `node:test` runner.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { access, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { promisify } from "node:util";
import { computePrdState } from "../calculator.js";
import { syncGitHubIssues } from "../github.js";
import { initRepo } from "../init.js";
import { parsePrdMarkdown, PrdParseError } from "../parser.js";
import { renderHtmlPreview, renderStatusMarkdown } from "../renderer.js";

const execFileAsync = promisify(execFile);

const SAMPLE_PRD = `---
project: "sample-app"
version: "1.2.3"
default_weight: 2
---

## [REQ-001] Setup

- **Weight:** 3
- **Priority:** P0
- **Depends On:** None
- **Description:** Set up project.
- **Acceptance Criteria:**
  - [x] Init repo
  - [x] Add build

## [REQ-002] Core Feature

- **Weight:** 5
- **Priority:** P1
- **Depends On:** REQ-001
- **Description:** Build core feature.
- **Acceptance Criteria:**
  - [x] Implement parser
  - [ ] Implement CLI

## [REQ-003] Dashboard

- **Priority:** P2
- **Depends On:** REQ-002
- **Description:** Render dashboard.
- **Acceptance Criteria:**
  - [ ] Render markdown
`;

describe("parsePrdMarkdown (REQ-002)", () => {
  it("parses frontmatter, requirements, default_weight, and acceptance criteria", () => {
    const parsed = parsePrdMarkdown(SAMPLE_PRD);
    assert.equal(parsed.project, "sample-app");
    assert.equal(parsed.version, "1.2.3");
    assert.equal(parsed.defaultWeight, 2);
    assert.equal(parsed.requirements.length, 3);
    assert.equal(parsed.requirements[0].weight, 3);
    assert.equal(parsed.requirements[2].weight, 2); // falls back to default_weight
    assert.deepEqual(parsed.requirements[1].dependsOn, ["REQ-001"]);
  });

  it("blocks JavaScript frontmatter execution for security", () => {
    const malicious = `---js
{ project: "pwned", version: "1.0.0" }
---
## [REQ-001] Test
- **Priority:** P0
- **Depends On:** None
- **Description:** Test
- **Acceptance Criteria:**
  - [ ] One
`;
    assert.throws(() => parsePrdMarkdown(malicious), PrdParseError);
  });

  it("throws actionable error with code and line on malformed requirement", () => {
    const bad = `---
project: "bad"
version: "0.1.0"
---
## [REQ-001] Missing Priority
- **Weight:** 2
- **Depends On:** None
- **Description:** Missing priority field
- **Acceptance Criteria:**
  - [ ] One
`;
    assert.throws(
      () => parsePrdMarkdown(bad),
      (err: unknown) => {
        assert.ok(err instanceof PrdParseError);
        assert.equal(err.code, "REQ-001");
        assert.ok(err.line && err.line > 0);
        return true;
      },
    );
  });

  it("throws when Depends On references an unknown requirement", () => {
    const badDep = `---
project: "bad"
version: "0.1.0"
---
## [REQ-001] Bad Dep
- **Priority:** P0
- **Depends On:** REQ-999
- **Description:** Unknown dep
- **Acceptance Criteria:**
  - [ ] One
`;
    assert.throws(() => parsePrdMarkdown(badDep), /REQ-999/);
  });
});

describe("syncGitHubIssues (REQ-003)", () => {
  it("skips sync with warning when env vars are missing", async () => {
    const warnings: string[] = [];
    const res = await syncGitHubIssues({
      token: "",
      repository: "",
      onWarn: (msg) => warnings.push(msg),
    });
    assert.equal(res.synced, false);
    assert.equal(res.issues, null);
    assert.equal(warnings.length, 1);
  });

  it("filters out pull requests and separates bugs from other issues", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          {
            number: 12,
            title: "Crash on empty PRD",
            labels: [{ name: "bug" }, { name: "P0" }],
            html_url: "https://github.com/acme/repo/issues/12",
          },
          {
            number: 15,
            title: "Update README",
            labels: [{ name: "docs" }],
            html_url: "https://github.com/acme/repo/pull/15",
            pull_request: {
              url: "https://api.github.com/repos/acme/repo/pulls/15",
            },
          },
          {
            number: 8,
            title: "Add JSON schema docs",
            labels: [{ name: "enhancement" }],
            html_url: "https://github.com/acme/repo/issues/8",
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const res = await syncGitHubIssues({
      token: "test-token",
      repository: "acme/repo",
      fetchImpl: mockFetch,
    });

    assert.equal(res.synced, true);
    assert.ok(res.issues);
    assert.equal(res.issues.bugs.length, 1);
    assert.equal(res.issues.bugs[0].number, 12);
    assert.deepEqual(res.issues.bugs[0].labels, ["bug", "P0"]);
    assert.equal(res.issues.other.length, 1);
    assert.equal(res.issues.other[0].number, 8);
  });
});

describe("computePrdState & renderStatusMarkdown (REQ-004, REQ-005)", () => {
  it("computes weighted completion, blocker status, and renders STATUS.md", () => {
    const parsed = parsePrdMarkdown(SAMPLE_PRD);
    const state = computePrdState(
      parsed,
      {
        bugs: [
          {
            number: 42,
            title: "Parser edge case",
            labels: ["bug", "P1"],
            url: "https://github.com/acme/repo/issues/42",
          },
        ],
        other: [],
      },
      "2026-12-02T16:00:00.000Z",
    );

    // Weights: REQ-001 (3 * 2/2 = 3), REQ-002 (5 * 1/2 = 2.5), REQ-003 (2 * 0/1 = 0)
    // Total weight = 10, completedWeight = 5.5 -> 55.0%
    assert.equal(state.schemaVersion, "1.0");
    assert.equal(state.summary.totalWeight, 10);
    assert.equal(state.summary.completedWeight, 5.5);
    assert.equal(state.summary.completionPercentage, 55);
    assert.equal(state.summary.completedRequirements, 1);
    assert.equal(state.summary.openBugsCount, 1);

    assert.equal(state.requirements[0].status, "done");
    assert.equal(state.requirements[1].status, "in_progress");
    assert.equal(state.requirements[2].status, "blocked");
    assert.deepEqual(state.requirements[2].blockedBy, ["REQ-002"]);

    const md = renderStatusMarkdown(state);
    assert.ok(md.includes("55.0%"));
    assert.ok(md.includes("2026-12-02 16:00:00 UTC"));
    assert.ok(md.includes("BLOCKED (waiting on REQ-002)"));
    assert.ok(md.includes("[#42](https://github.com/acme/repo/issues/42)"));
    assert.ok(md.includes("<details>"));
    assert.ok(md.includes("REQ-001"));
  });

  it("renders self-contained HTML preview and escapes untrusted content", () => {
    const xssPrd = `---
project: "<script>alert(1)</script>"
version: "1.0.0"
---

## [REQ-001] <b>Unsafe</b> Title

- **Weight:** 2
- **Priority:** P0
- **Depends On:** None
- **Description:** Test escaping.
- **Acceptance Criteria:**
  - [x] Escape <img src=x onerror=alert(1)>
`;
    const parsed = parsePrdMarkdown(xssPrd);
    const state = computePrdState(
      parsed,
      {
        bugs: [
          {
            number: 7,
            title: "Bug <script>bad()</script>",
            labels: ["bug"],
            url: "https://github.com/acme/repo/issues/7",
          },
        ],
        other: [],
      },
      "2026-12-02T16:00:00.000Z",
    );

    const html = renderHtmlPreview(state);
    assert.ok(html.startsWith("<!DOCTYPE html>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(html.includes("&lt;b&gt;Unsafe&lt;/b&gt; Title"));
    assert.ok(html.includes("100.0%"));
    assert.ok(html.includes("#7 Bug &lt;script&gt;bad()&lt;/script&gt;"));
    assert.ok(!html.includes("<script>alert(1)</script>"));
    assert.ok(!html.includes("<img src=x"));
  });
});

describe("initRepo (REQ-006)", () => {
  it("creates starter files without overwriting unless --force is set", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "tracka-test-"));
    try {
      const first = await initRepo({ cwd: tmpDir, force: false });
      assert.deepEqual(first.created, [
        "docs/PRD.md",
        ".github/workflows/tracka.yml",
      ]);
      assert.deepEqual(first.skipped, []);

      // Modify PRD.md to verify no overwrite without --force
      const prdPath = path.join(tmpDir, "docs", "PRD.md");
      await writeFile(prdPath, "custom content", "utf8");

      const second = await initRepo({ cwd: tmpDir, force: false });
      assert.deepEqual(second.created, []);
      assert.deepEqual(second.skipped, [
        "docs/PRD.md",
        ".github/workflows/tracka.yml",
      ]);
      assert.equal(await readFile(prdPath, "utf8"), "custom content");

      const third = await initRepo({ cwd: tmpDir, force: true });
      assert.deepEqual(third.created, [
        "docs/PRD.md",
        ".github/workflows/tracka.yml",
      ]);
      assert.notEqual(await readFile(prdPath, "utf8"), "custom content");
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("CLI sync --html and --preview", () => {
  const cliPath = path.resolve(process.cwd(), "dist", "cli.js");

  it("generates .tracka/preview.html only when --html or --preview is passed", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "tracka-cli-"));
    try {
      await initRepo({ cwd: tmpDir });

      // Default sync should not create preview.html
      await execFileAsync(process.execPath, [cliPath, "sync"], { cwd: tmpDir });
      await assert.rejects(
        () => access(path.join(tmpDir, ".tracka", "preview.html")),
        /ENOENT/,
      );

      // sync --html creates preview.html
      const { stdout: htmlOut } = await execFileAsync(
        process.execPath,
        [cliPath, "sync", "--html"],
        { cwd: tmpDir },
      );
      assert.ok(htmlOut.includes(".tracka/preview.html"));
      const htmlContent = await readFile(
        path.join(tmpDir, ".tracka", "preview.html"),
        "utf8",
      );
      assert.ok(htmlContent.includes("my-project"));
      assert.ok(htmlContent.includes("REQ-001"));

      // Remove and verify --preview alias also creates preview.html
      await rm(path.join(tmpDir, ".tracka", "preview.html"));
      await execFileAsync(process.execPath, [cliPath, "sync", "--preview"], {
        cwd: tmpDir,
      });
      const previewContent = await readFile(
        path.join(tmpDir, ".tracka", "preview.html"),
        "utf8",
      );
      assert.ok(previewContent.includes("REQ-002"));
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
