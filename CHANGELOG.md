# Changelog

All notable changes to `@velakit/querykeep` are listed here. Version 0.1.0 was published as `querykeep`. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). While the version is `0.x`, a minor release may break the API; each breaking change is listed under Breaking.

## [Unreleased]

### Changed

- The package is now `@velakit/querykeep`. It was `querykeep`. Change your install command and your imports.
- `rxjs` is a regular dependency. It was a peer dependency. You no longer install it yourself; an app that already uses RxJS 7.8+ shares the same copy.

### Docs

- New documentation site structure: Start, Demos, Concepts, Guides, and Reference.
- New live demos: a simulated playground and a TfL departure board.
- Fixed internal links that ignored the `/querykeep` base path and returned 404.
- Shorter package README that links to the site.

## [0.1.0] - 2026-10-18

First public release.

[Unreleased]: https://github.com/velakit/querykeep/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/velakit/querykeep/releases/tag/v0.1.0
