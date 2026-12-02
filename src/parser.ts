import matter from "gray-matter";
import {
  FrontmatterSchema,
  ParsedPrdSchema,
  ParsedRequirementSchema,
  type AcceptanceCriterion,
  type ParsedPrd,
  type ParsedRequirement,
} from "./types.js";

export class PrdParseError extends Error {
  readonly line?: number;
  readonly code?: string;

  constructor(message: string, options?: { line?: number; code?: string }) {
    const prefixParts: string[] = [];
    if (options?.code) prefixParts.push(`[${options.code}]`);
    if (options?.line !== undefined) prefixParts.push(`Line ${options.line}`);
    const prefix = prefixParts.length > 0 ? `${prefixParts.join(" ")}: ` : "";
    super(`${prefix}${message}`);
    this.name = "PrdParseError";
    this.line = options?.line;
    this.code = options?.code;
  }
}

const DISABLED_JS_ENGINE = {
  parse: (): never => {
    throw new PrdParseError("JavaScript frontmatter is disabled for security.");
  },
  stringify: (): never => {
    throw new PrdParseError("JavaScript frontmatter is disabled for security.");
  },
};

const REQ_HEADING_RE = /^##\s+\[(REQ-\d+)\]\s+(.+?)\s*$/;
const META_FIELD_RE = /^-\s+\*\*([^*]+):\*\*\s*(.*?)\s*$/;
const CHECKBOX_RE = /^\s*-\s+\[([ xX])\]\s+(.+?)\s*$/;

function parseDependsOn(raw: string, line: number, code: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed || /^none$/i.test(trimmed) || trimmed === "-") {
    return [];
  }
  const deps = trimmed
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const dep of deps) {
    if (!/^REQ-\d+$/.test(dep)) {
      throw new PrdParseError(
        `Invalid dependency '${dep}' in Depends On. Expected REQ-XXX format.`,
        { line, code }
      );
    }
    if (dep === code) {
      throw new PrdParseError(`Requirement cannot depend on itself (${code}).`, {
        line,
        code,
      });
    }
  }
  return Array.from(new Set(deps)).sort();
}

export function parsePrdMarkdown(markdown: string): ParsedPrd {
  let parsedMatter: matter.GrayMatterFile<string>;
  try {
    parsedMatter = matter(markdown, {
      engines: {
        js: DISABLED_JS_ENGINE,
        javascript: DISABLED_JS_ENGINE,
      },
    });
  } catch (err) {
    if (err instanceof PrdParseError) throw err;
    throw new PrdParseError(
      `Failed to parse YAML frontmatter: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const fmResult = FrontmatterSchema.safeParse(parsedMatter.data);
  if (!fmResult.success) {
    const issues = fmResult.error.issues
      .map((i) => `${i.path.join(".") || "frontmatter"}: ${i.message}`)
      .join("; ");
    throw new PrdParseError(`Invalid frontmatter: ${issues}`, { line: 1 });
  }

  const frontmatter = fmResult.data;

  // Compute the 1-based line offset where the markdown body starts
  const allLines = markdown.split(/\r?\n/);
  const bodyLines = parsedMatter.content.split(/\r?\n/);
  const bodyStartLine = allLines.length - bodyLines.length + 1;

  interface RawSection {
    code: string;
    title: string;
    line: number;
    lines: Array<{ text: string; line: number }>;
  }

  const sections: RawSection[] = [];
  let current: RawSection | null = null;

  for (let i = 0; i < bodyLines.length; i++) {
    const text = bodyLines[i];
    const lineNum = bodyStartLine + i;
    const headingMatch = REQ_HEADING_RE.exec(text);
    if (headingMatch) {
      if (current) {
        sections.push(current);
      }
      current = {
        code: headingMatch[1],
        title: headingMatch[2],
        line: lineNum,
        lines: [],
      };
    } else if (current) {
      current.lines.push({ text, line: lineNum });
    }
  }
  if (current) {
    sections.push(current);
  }

  if (sections.length === 0) {
    throw new PrdParseError(
      "No requirements found. Expected headings like '## [REQ-001] Title'."
    );
  }

  const seenCodes = new Set<string>();
  const requirements: ParsedRequirement[] = [];

  for (const section of sections) {
    if (seenCodes.has(section.code)) {
      throw new PrdParseError(`Duplicate requirement code '${section.code}'.`, {
        line: section.line,
        code: section.code,
      });
    }
    seenCodes.add(section.code);

    let weight: number | undefined;
    let priority: string | undefined;
    let dependsOn: string[] = [];
    let description: string | undefined;
    const acceptanceCriteria: AcceptanceCriterion[] = [];
    let inAcceptanceCriteria = false;

    for (const { text, line } of section.lines) {
      const metaMatch = META_FIELD_RE.exec(text);
      if (metaMatch) {
        const key = metaMatch[1].trim().toLowerCase();
        const value = metaMatch[2].trim();
        inAcceptanceCriteria = false;

        if (key === "weight") {
          const num = Number(value);
          if (!Number.isFinite(num) || num <= 0) {
            throw new PrdParseError(
              `Invalid Weight '${value}'. Must be a positive number.`,
              { line, code: section.code }
            );
          }
          weight = num;
        } else if (key === "priority") {
          priority = value;
        } else if (key === "depends on") {
          dependsOn = parseDependsOn(value, line, section.code);
        } else if (key === "description") {
          description = value;
        } else if (key === "acceptance criteria") {
          inAcceptanceCriteria = true;
        }
        continue;
      }

      if (inAcceptanceCriteria) {
        const cbMatch = CHECKBOX_RE.exec(text);
        if (cbMatch) {
          acceptanceCriteria.push({
            done: cbMatch[1].toLowerCase() === "x",
            text: cbMatch[2].trim(),
          });
        } else if (/^##\s+/.test(text) || /^#\s+/.test(text)) {
          inAcceptanceCriteria = false;
        }
      }
    }

    const candidate = {
      code: section.code,
      title: section.title,
      weight: weight ?? frontmatter.default_weight,
      priority,
      dependsOn,
      description,
      acceptanceCriteria,
      line: section.line,
    };

    const reqResult = ParsedRequirementSchema.safeParse(candidate);
    if (!reqResult.success) {
      const issues = reqResult.error.issues
        .map((i) => `${i.path.join(".") || "requirement"}: ${i.message}`)
        .join("; ");
      throw new PrdParseError(`Malformed requirement: ${issues}`, {
        line: section.line,
        code: section.code,
      });
    }

    requirements.push(reqResult.data);
  }

  // Validate all dependency references exist
  for (const req of requirements) {
    for (const dep of req.dependsOn) {
      if (!seenCodes.has(dep)) {
        throw new PrdParseError(
          `Unknown dependency '${dep}' referenced in Depends On.`,
          { line: req.line, code: req.code }
        );
      }
    }
  }

  // Sort requirements deterministically by code
  requirements.sort((a, b) => a.code.localeCompare(b.code));

  return ParsedPrdSchema.parse({
    project: frontmatter.project,
    version: frontmatter.version,
    defaultWeight: frontmatter.default_weight,
    requirements,
  });
}
