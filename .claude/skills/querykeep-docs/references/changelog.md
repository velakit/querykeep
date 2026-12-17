# Changelog and release notes

## `CHANGELOG.md` (repository root)

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow SemVer. While the version is `0.x`, a minor bump may break; say so explicitly.

```md
## [0.2.0] - 2027-01-10

### Breaking

- `refresh()` returns a boolean. It returned `void`. Code that ignored the result needs no change.

### Added

- `triggerSkipped` events carry `reason: 'busy' | 'cannotRun'`.

### Fixed

- A queued wait no longer retries after `client.dispose()`; it records `AdmissionClosedError`.

### Docs

- New guide: Retry after a 429.
```

- Sections in this order, omit empty ones: Breaking, Added, Changed, Deprecated, Removed, Fixed, Security, Docs.
- One bullet per user-visible change. Start with the API name in code formatting.
- A breaking bullet says what the reader must change, or that nothing needs to change.
- Link the issue or PR at the end of the bullet when one exists.
- Keep an `## [Unreleased]` section at the top while work is in progress.
- Dependency-only changes go under Changed only when they affect consumers (for example a peer or runtime dependency move).

## GitHub release body

- First line: one sentence that says what the release is for.
- Then the changelog section for that version, copied unchanged.
- Then an install line: `npm install @velakit/querykeep@x.y.z`.
- No emoji headings, no thanks section unless there are outside contributors to thank by handle.
