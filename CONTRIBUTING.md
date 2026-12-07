# Contributing to `tracka`

Thank you for your interest in contributing to `@iamifechi/tracka`!

## Prerequisites

- **Node.js** `>=22.0.0` (uses native `fetch`, `node:test`, and `node:util` `parseArgs`)
- **npm**

## Local Setup

1. Fork and clone the repository:

   ```bash
   git clone https://github.com/iamifechi/tracka.git
   cd tracka
   ```

2. Install dependencies and build:

   ```bash
   npm install
   npm run build
   ```

3. Run the test suite:

   ```bash
   npm test
   ```

4. (Optional) Link the CLI globally while developing so `tracka` points to your local build:

   ```bash
   npm link
   ```

## Project Structure

- `src/types.ts` — Canonical Zod schemas and inferred TypeScript types (`ParsedPrd`, `PrdState`, etc.)
- `src/parser.ts` — Markdown + YAML frontmatter parser (`docs/PRD.md`) with line/code-aware `PrdParseError`
- `src/github.ts` — Zero-SDK GitHub REST API issue sync using native `fetch`
- `src/calculator.ts` — Weighted completion, dependency blocker resolution, and deterministic `.tracka/state.json` persistence
- `src/renderer.ts` — `STATUS.md` Markdown dashboard and self-contained `.tracka/preview.html` renderer
- `src/init.ts` — Repo scaffolding templates (`docs/PRD.md` and `.github/workflows/tracka.yml`)
- `src/cli.ts` — CLI entrypoint (`init`, `check`, `sync`)
- `src/test/tracka.test.ts` — Unit and CLI integration tests using `node:test`

## Guidelines

- **Keep it lightweight:** Avoid adding heavy runtime dependencies; prefer Node.js 22+ built-ins.
- **TypeScript ESM:** Relative imports must use `.js` extensions (e.g., `import { ... } from "./parser.js"`).
- **Deterministic outputs:** Sort arrays and round floating-point numbers so repeated runs on unchanged inputs produce clean Git diffs.
- **Security:** Never enable `gray-matter` JS frontmatter engines, and always escape untrusted PRD/issue strings when rendering HTML.
- **Tests:** Add or update unit/CLI tests in `src/test/tracka.test.ts` for any behavior changes.

## Pull Request Checklist

1. Run `npm run build` and ensure there are no TypeScript errors.
2. Run `npm test` and verify all tests pass.
3. Update `README.md` if you add or change CLI commands, flags, or outputs.
4. Keep commits focused and descriptive.
