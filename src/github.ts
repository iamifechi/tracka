import { z } from "zod";
import type { GitHubIssue, IssuesState } from "./types.js";

const RawGitHubLabelSchema = z.union([
  z.string(),
  z.object({ name: z.string() }),
]);

const RawGitHubIssueItemSchema = z
  .object({
    number: z.number().int().positive(),
    title: z.string(),
    labels: z.array(RawGitHubLabelSchema).default([]),
    html_url: z.string().url(),
    pull_request: z.unknown().optional(),
  })
  .passthrough();

/** Configuration options for `syncGitHubIssues`, including injectable `fetch` for tests. */
export interface GitHubSyncOptions {
  token?: string;
  repository?: string;
  fetchImpl?: typeof fetch;
  onWarn?: (message: string) => void;
}

/** Result returned by `syncGitHubIssues`; `issues` is `null` when sync is skipped or fails. */
export interface GitHubSyncResult {
  synced: boolean;
  issues: IssuesState | null;
}

/** Extracts the `rel="next"` pagination URL from a GitHub REST `Link` header, if present. */
function parseNextLink(linkHeader: string | null): string | null {
  if (!linkHeader) return null;
  for (const part of linkHeader.split(",")) {
    const match = /<([^>]+)>;\s*rel="next"/.exec(part.trim());
    if (match) {
      return match[1];
    }
  }
  return null;
}

/**
 * Fetches open GitHub Issues via native `fetch`, filtering out pull requests and
 * separating `bug`-labeled issues from general tasks.
 * Gracefully skips with a warning when `GITHUB_TOKEN` or `GITHUB_REPOSITORY` is missing.
 */
export async function syncGitHubIssues(
  options: GitHubSyncOptions = {},
): Promise<GitHubSyncResult> {
  const token = options.token ?? process.env.GITHUB_TOKEN;
  const repository = options.repository ?? process.env.GITHUB_REPOSITORY;
  const fetchImpl = options.fetchImpl ?? fetch;
  const warn = options.onWarn ?? ((msg: string) => console.warn(msg));

  if (!token || !repository) {
    warn(
      "Warning: GITHUB_TOKEN or GITHUB_REPOSITORY not set; skipping GitHub issue sync.",
    );
    return { synced: false, issues: null };
  }

  const repoParts = repository.split("/");
  if (repoParts.length !== 2 || !repoParts[0] || !repoParts[1]) {
    warn(
      `Warning: Invalid GITHUB_REPOSITORY '${repository}' (expected 'owner/repo'); skipping GitHub issue sync.`,
    );
    return { synced: false, issues: null };
  }

  const [owner, repo] = repoParts;
  let nextUrl: string | null =
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?state=open&per_page=100`;

  const bugs: GitHubIssue[] = [];
  const other: GitHubIssue[] = [];

  try {
    while (nextUrl) {
      const response = await fetchImpl(nextUrl, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "tracka",
        },
      });

      if (!response.ok) {
        warn(
          `Warning: GitHub API returned HTTP ${response.status} (${response.statusText}); skipping GitHub issue sync.`,
        );
        return { synced: false, issues: null };
      }

      const rawData: unknown = await response.json();
      const items = z.array(RawGitHubIssueItemSchema).parse(rawData);

      for (const item of items) {
        // GitHub's /issues endpoint includes pull requests; filter them out
        if ("pull_request" in item && item.pull_request !== undefined) {
          continue;
        }

        const labels = item.labels
          .map((label) => (typeof label === "string" ? label : label.name))
          .filter(Boolean)
          .sort((a, b) => a.localeCompare(b));

        const issue: GitHubIssue = {
          number: item.number,
          title: item.title,
          labels,
          url: item.html_url,
        };

        if (labels.some((l) => l.toLowerCase() === "bug")) {
          bugs.push(issue);
        } else {
          other.push(issue);
        }
      }

      nextUrl = parseNextLink(response.headers.get("link"));
    }
  } catch (err) {
    warn(
      `Warning: GitHub issue sync failed (${err instanceof Error ? err.message : String(err)}); preserving cached issues if available.`,
    );
    return { synced: false, issues: null };
  }

  bugs.sort((a, b) => a.number - b.number);
  other.sort((a, b) => a.number - b.number);

  return {
    synced: true,
    issues: { bugs, other },
  };
}
