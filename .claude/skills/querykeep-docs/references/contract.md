# Contract, architecture, roadmap

These three files sit in `packages/querykeep/`. They are for maintainers and for anyone who needs the exact guarantee. Here the STE rules apply at 100%: no contractions, no analogies, no motivation beyond one clause.

## `CONTRACT.md` — normative

- Sections: In scope · Out of scope · Rules · Acceptance scenarios · Still open.
- Every rule is one bullet with one testable statement. Use "is", "does", "does not". Never "should".
- Each acceptance scenario has an ID (`A01`…). IDs are permanent: do not renumber. Retire an ID by marking it "Removed in x.y.z".
- A new public behavior adds a rule and, when it is observable in a test, a scenario. Reference the test name in the PR, not in the file.
- A change to a rule is a breaking change unless it only adds a guarantee. Note it in the changelog.

## `ARCHITECTURE.md` — how it is built

- Explains modules, data flow, and the reasons for structural choices.
- Uses Mermaid for flow diagrams (rendered on GitHub; the site does not embed this file).
- Does not restate the contract. Link to the rule instead.
- "What was removed" and "Deferred" sections stay short and dated by version.

## `ROADMAP.md` — candidate work

- Each item: ID (`R1`…), status (`idea`, `ready`, `doing`, `done`, `rejected`), size, contract impact, proposed shape, open questions, reason.
- The admission rule at the top decides whether a request belongs in the library. Apply it before adding an item.
- Nothing in the docs site promises a roadmap item.

## Checklist

- [ ] Each new rule is testable as written.
- [ ] Scenario IDs are unchanged or retired, never reused.
- [ ] Reference pages on the site still agree with the contract.
