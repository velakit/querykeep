# Docs site (`apps/docs`)

Starlight on Astro, deployed to `https://velakit.github.io/querykeep/`.

## Information architecture

Every page has exactly one type. Mixed pages are the main reason docs get hard to read. Pick the type first, then use its template.

| Section   | Type        | Reader's question                       | Folder       |
| --------- | ----------- | --------------------------------------- | ------------ |
| Start     | Tutorial    | "Get me to a working query."            | `start/`     |
| Demos     | Demo        | "Show me it working."                   | `demo/`      |
| Concepts  | Explanation | "How does this work, and why this way?" | `concepts/`  |
| Guides    | How-to      | "How do I do X?"                        | `guides/`    |
| Reference | Reference   | "What exactly does X do?"               | `reference/` |

The landing page (`index.mdx`) is a splash page, not a tutorial. "Why Querykeep" lives in `concepts/why.md`.

The sidebar is explicit in `apps/docs/astro.config.mjs`. Add every new page there, in reading order.

## Templates

### Tutorial

- Goal in the first sentence. What the reader has at the end.
- Numbered steps: wrap one ordered list in the project `Steps` component (`import Steps from '../../../components/Steps.astro'`). Do not use Starlight's `<Steps>`: its native Markdown dependency does not install under Bun. Each step has one action and the visible result.
- No edge cases. No option tables. Link to Concepts and Reference at the end in a "Next" section.
- Every step's code builds on the previous one.

### Explanation (Concepts)

- Open with the problem the mechanism solves, in two or three sentences.
- Give the mental model, preferably with a diagram (`TimingLanes` component or an inline SVG).
- Walk through one concrete scenario in the transit domain.
- End with "Rules" — a short bullet list of the guarantees — and link to the reference for the full list.
- At most 3 consecutive rule sentences in running prose.

### How-to (Guides)

- Title is a task: "Retry after a 429", "Pause while the tab is hidden".
- One paragraph: when you need this.
- The code.
- What happens, in two to five sentences. Name the state the reader will see.
- Optional "Variations" and "Pitfalls" headings.

### Reference

- One `##` per export or per type. Signature first, in a `ts` block.
- Then a definition list or table of options with defaults.
- Then behavior as short rule sentences, grouped by topic. This is the one page type where rules may run in a list.
- No tutorials or motivation. Link to the concept page instead.

### Demo

- One sentence: what the demo proves.
- The interactive component.
- "What to try" — three to five actions with the expected effect.
- "How it is built" — the relevant query setup in a code block, under 30 lines.

## Frontmatter

```yaml
---
title: Retry after a 429 # sentence case, no trailing period
description: Parse Retry-After and pause one provider without stopping the others. # one sentence, ends with a period, used for SEO and link previews
---
```

Add `sidebar: { label: … }` only when the title is too long for the sidebar.

## Links

- Write internal links root-relative to the site, without the base path: `[admission](/concepts/admission/)`. A remark plugin adds `/querykeep`. Never hardcode `/querykeep/` in Markdown. Exception: frontmatter values such as `hero.actions[].link` are not rewritten, so they must include `/querykeep/`.
- End internal links with a slash.
- Link a term on its first use per page, not on every use.
- `bun run --filter docs build` runs the link check. A broken internal link fails the build.

## Components

Import from `@astrojs/starlight/components`: `Aside`, `Tabs`, `TabItem`, `Card`, `CardGrid`, `LinkCard`, `Badge`. Use `.mdx` only when the page uses a component.

Project components live in `apps/docs/src/components/`:

- `Steps.astro` — numbered tutorial steps (see Tutorial).
- `TimingLanes.astro` — static timing diagram (lanes of phase segments). Use for any explanation of cycles, admission, or cooldown.
- `Playground` — the simulated demo. `TflBoard` — the live TfL demo. Only the demo pages embed these.

Asides: `note` for context, `tip` for a better alternative, `caution` for behavior that surprises (dropped triggers, slots held by sources that ignore abort), `danger` only for data loss. At most two asides per page.

## Visual language

- Dot-matrix (Doto) is for the logo, `h1` on the landing page, and the live board. Never for body text or `h2`+.
- Phase colors are fixed across diagrams and demos: `idle` grey, `waiting` lilac, `fetching` amber, `backoff` red, cooldown hatched lilac. Use the CSS variables `--qk-phase-*`, never raw hex.

## Checklist

- [ ] The page has one type and follows its template.
- [ ] The page is in the sidebar.
- [ ] `title` and `description` are set; description is one sentence.
- [ ] Internal links are root-relative and end with `/`.
- [ ] Code imports from `@velakit/querykeep` and uses the glossary's example domain.
- [ ] The docs build passes.
