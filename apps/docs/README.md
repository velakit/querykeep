# Docs

Starlight site for Querykeep: <https://velakit.github.io/querykeep/>.

The demos import the library, so build it first:

```sh
bun run --filter @velakit/querykeep build
bun run dev
```

Write pages with the rules in [`.claude/skills/querykeep-docs`](../../.claude/skills/querykeep-docs/SKILL.md). Internal links are root-relative without the base path (`/concepts/admission/`); `src/plugins/remark-base-links.mjs` adds `/querykeep`, and `starlight-links-validator` fails the build on a broken link.
