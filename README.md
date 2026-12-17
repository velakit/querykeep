# Querykeep

Shared in-memory snapshots of async sources, with admission and retries.

[Documentation](https://velakit.github.io/querykeep/) · [Live demo](https://velakit.github.io/querykeep/demo/playground/) · [npm](https://www.npmjs.com/package/@velakit/querykeep) · [API reference](https://velakit.github.io/querykeep/reference/client/) · [License](LICENSE)

Querykeep polls an asynchronous source on a schedule and keeps the last good result, the error, and the phase in one place. One client shares concurrency, start spacing, and cooldown across its queries. If you want to use the library, start with the [package README](packages/querykeep/README.md) or the [documentation](https://velakit.github.io/querykeep/).

## Repository layout

```
querykeep/
├── .claude/skills/querykeep-docs/  # Writing rules for every docs surface.
├── apps/docs/                      # Starlight documentation site, with the live demos.
└── packages/querykeep/             # The published library.
    ├── src/                        # Source. src/index.ts is the only entry.
    ├── test/                       # Bun tests.
    ├── examples/                   # Runnable examples (bun run demo).
    ├── CONTRACT.md                 # Normative behavior.
    ├── ARCHITECTURE.md             # How it is built.
    └── ROADMAP.md                  # Candidate work.
```

## Development

```sh
bun install
bun run --filter @velakit/querykeep test
bun run --filter @velakit/querykeep typecheck
bun run --filter @velakit/querykeep build
bun run --filter @velakit/querykeep demo   # polls a few VBB stops until Ctrl+C
```

Lint and format from the root with `bun run lint` and `bun run fmt`.

To work on the docs site, build the library once (the demos import it), then start the dev server:

```sh
bun run --filter @velakit/querykeep build
bun run --filter docs dev
```

## Documentation

The site lives in `apps/docs`. `CONTRACT.md` is the source of truth for behavior. Every page, README, and changelog entry follows [`.claude/skills/querykeep-docs`](.claude/skills/querykeep-docs/SKILL.md): read it before you write. The docs build fails on a broken internal link.

## Releasing

Update `CHANGELOG.md` and the version in `packages/querykeep/package.json`, merge to `main`, then publish a GitHub release tagged `vX.Y.Z`. The `Publish` workflow builds, tests, and publishes to npm with trusted publishing. It skips a version that npm already has.

## License

[MIT](LICENSE)
