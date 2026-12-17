# READMEs

There are two. They have different readers. Neither one restates the docs site.

## `packages/querykeep/README.md` — npm and package page

Reader: someone who found the package on npm and decides in under a minute whether to read more.

Structure, in this order and nothing else:

1. `# Querykeep` and one-line tagline (same as `package.json` `description`).
2. Link row: Documentation · Live demo · API reference · GitHub.
3. One paragraph: what it does, for whom.
4. "Use it when / use something else when": two short bullet lists, three items each at most.
5. `## Install` — the `npm install` line, the other package managers in one sentence, the runtime floor in one sentence.
6. `## Example` — one snippet under 30 lines: create a client, one query, subscribe, refresh. No 429 handling, no options beyond what the example needs.
7. `## Learn more` — links to Quickstart, Concepts, Guides, Reference, Demo.
8. `## License`.

Target: under 100 lines. Every detailed rule belongs on the site. Links are absolute (`https://yarychh.github.io/querykeep/...`) because npm does not resolve relative links.

## `README.md` (repository root) — GitHub visitors and contributors

1. Title, tagline, link row (same as the package README).
2. One paragraph and a pointer to the package README for users.
3. `## Repository layout` — the tree with one comment per entry.
4. `## Development` — install, test, typecheck, build, docs dev server, the demo script.
5. `## Documentation` — where docs live, that they follow `.claude/skills/querykeep-docs`, and that `CONTRACT.md` is normative.
6. `## Releasing` — one paragraph: tag, GitHub release, the publish workflow.
7. `## License`.

## Checklist

- [ ] The example in the package README is the same code as step 2 of the site's Quickstart, or a strict subset.
- [ ] No rule appears in a README that is not also on the site.
- [ ] Links in the package README are absolute.
