---
name: querykeep-docs
description: Language, style, structure, and source-of-truth rules for every piece of Querykeep prose — the Starlight docs site (apps/docs), the root and package READMEs, CONTRACT.md, ARCHITECTURE.md, ROADMAP.md, the changelog, and GitHub release notes. Use before writing, rewriting, reviewing, or restructuring any of them, and when a code change alters documented behavior.
---

# Querykeep docs

Querykeep is a small library with many exact rules. The docs fail in two opposite ways: marketing fluff that hides the rules, or a wall of rules that nobody can learn from. This skill keeps every surface between those two.

## 1. Pick the surface, then load its reference

| You are editing                                | Load                      |
| ---------------------------------------------- | ------------------------- |
| A page in `apps/docs/src/content/docs/`        | `references/docs-site.md` |
| `README.md` or `packages/querykeep/README.md`  | `references/readmes.md`   |
| `CONTRACT.md`, `ARCHITECTURE.md`, `ROADMAP.md` | `references/contract.md`  |
| `CHANGELOG.md` or a GitHub release body        | `references/changelog.md` |

Always read `references/glossary.md` before you write a sentence that names a concept. Load only the references you need.

## 2. Source of truth

Facts flow one way. Never invent behavior in prose.

1. **Code and tests** in `packages/querykeep/src` and `test/` decide what is true.
2. **`CONTRACT.md`** is the normative list of rules. A behavior that users can rely on is written here first.
3. **Reference pages** (`apps/docs/.../reference/`) restate the contract per export, with types.
4. **Concept pages and guides** explain and apply those rules. They link to the reference instead of repeating every edge case.
5. **READMEs** are short entry points. They link to the site instead of restating it.

When behavior changes: update the contract, then the reference page, then any concept page or guide that shows it, then the changelog. When you find prose that contradicts the code, the code wins — fix the prose, or flag the code as a bug. Do not "fix" it by softening the wording.

One fact lives in one place in full. Elsewhere, summarize in one sentence and link.

## 3. Voice

Write for a TypeScript developer who polls a rate-limited source and knows promises. Do not assume they know RxJS.

Base the language on ASD-STE100, applied at about 80%: strict for rules, relaxed for explanation.

**Always**

- Use the active voice and the present tense. "`dispose()` completes `state$`." not "`state$` will be completed".
- Address the reader as "you". Name the library "Querykeep" in prose and `@velakit/querykeep` only as the package name.
- Use one term for one concept, exactly as in the glossary. Do not swap "cycle" for "run", "request", or "fetch".
- Put one rule in one sentence. A rule sentence has at most about 20 words.
- Start a section with what the reader gets or why it matters. Put the edge cases after the main path.
- Say why when a rule surprises: "A busy trigger is dropped, not queued, so a slow source cannot build a backlog."
- Prefer concrete examples over abstract claims. Use the transit domain (see glossary) so examples connect across pages.
- Use sentence case for headings. Make headings describe the content ("Retry after a 429"), not label it ("Retries").

**Never**

- Marketing words: "simply", "just", "easy", "powerful", "blazing", "seamless", "robust", "effortless", "magic".
- Hedges for exact behavior: "should", "might", "usually", "in most cases". The library is deterministic. Say what happens.
- Future tense for current behavior, and promises about future features outside `ROADMAP.md`.
- Exclamation marks, emoji in prose, rhetorical questions.
- A list of more than seven bullets without a grouping heading.
- Three or more rule sentences in a row without an example, a heading, or a sentence that says why. That is the "wall of rules" failure. Move the excess rules to the reference page and link.

  Before (wall of rules):

  > `refresh()` returns `true` when it delivers a trigger. It returns `false` when the query is disposed. It returns `false` when a cycle is in progress. A call from a subscriber is deferred and returns `false`.

  After (concept page):

  > Call `refresh()` when you know the data changed, for example after a user action. It only starts a cycle when the query is idle, so a burst of clicks cannot pile up requests; it returns `false` when it did nothing. The [Query reference](/reference/query/) lists every case.

**Relaxed on purpose** (the 20% that keeps the text natural)

- Connecting sentences that explain motivation may be longer than 20 words.
- Contractions are fine in guides and tutorials ("don't", "it's"). Avoid them in the contract and the reference.
- A short analogy is allowed once per page when it clarifies a mechanism (the departure board, the queue at a counter). Do not stack analogies.

## 4. Code in docs

- Every snippet must type-check against the public API in `packages/querykeep/src/index.ts`. Import from `@velakit/querykeep`, never from a source path.
- Show imports in the first runnable snippet of a page. Later snippets may omit them. Type signatures on reference pages are not runnable snippets and need no imports.
- A helper that the snippet does not define is declared, not implied: `declare function render(board: Departure[]): void;` — or named so its role is obvious and listed once in prose.
- Format with the repo Prettier config (100 columns, single quotes, trailing commas).
- Keep snippets to the smallest code that shows the point. Show one new idea per snippet.
- Comments in code say what the reader cannot see from the code (`// true only when this call started a cycle`), not what the code does.
- Use numeric separators for durations: `30_000`, and name the unit in prose: "30 seconds".

## 5. Before you finish

- [ ] Every behavior claim traces to `CONTRACT.md` or the code. You checked it, not remembered it.
- [ ] Terms match the glossary.
- [ ] No banned words or hedges (`grep -nE "simply|just |easy|powerful|seamless|should|might"` on the changed files).
- [ ] The surface reference's checklist passes.
- [ ] `bun run fmt:check` passes. For site changes, `bun run --filter docs build` passes, including the link check.
