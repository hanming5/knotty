# Delivery

How a change gets from an idea to a merged PR, and where each record lives. This is the process; what to build and where it goes in the code, by what you want to achieve, is in [Workflows](workflows.md), and how to verify a change is in [CONTRIBUTING.md](../CONTRIBUTING.md).

## Where each thing lives

| What | Where |
|---|---|
| Planned work and its state | The private unpivotal project «Knotty», linked to this repository |
| Decisions, invariants and open questions | [docs/PROPUESTA.md](PROPUESTA.md), as `D<n>` entries (in Spanish) |
| Design findings | [Decision history](../design/decisions-history.md) for numbered findings and [screen rules](../design/DECISIONS.md) for current behavior |
| The diary of a delivery | Its PR body |

Markdown never tracks the state of work: no TODO lists, no «pending» sections. That is the board's job. GitHub Project #12 was the board until 2026-12-15 and is no longer updated.

## The board

| Field | Values |
|---|---|
| List | `Icebox` (an idea with no place in the plan) · `Backlog` (planned, in order) · `Current` (this week) |
| Type | `feature` (value for the person; needs points to leave the Icebox) · `bug` · `chore` (work nobody sees, with no review) |
| Points | `0`, `1`, `2`, `3`, `5`, `8`, features only |
| State | `unstarted` → `started` → `finished` → `delivered` → `accepted` or `rejected` |

The order of the Backlog is the priority. A story is private: it has a number on the board, and nothing about it is public until a PR names it.

## Two lanes to a PR

### Planned work

Features, ideas, and debt someone decided to pay.

1. A story in the Icebox, or in the Backlog when it is planned. Search the board first: one story per problem.
2. When work starts, **start** the story. Decisions, findings and changes of course go in its notes, not in every step.
3. The PR names the story as `unpivotal story <n>`, never `#<n>`: on GitHub, `#<n>` links an issue or PR of this repository.
4. When the PR merges, add a note with what changed and how it was verified, **finish** the story and **deliver** it (a chore is only finished). Only the owner accepts or rejects.
5. If the work decides something new, the decision lands in the same PR (see below).

An issue someone opens on GitHub is answered there. If it turns into planned work, it gets a story that names the issue, and the PR says `Closes #<n>` for that issue.

### Maintenance

A fix, chore, docs, CI change or dependency bump found while working can go straight to a PR, with no story and no issue. The PR body is the record: what changed, why, and how it was verified. Say there is nothing to close, as #413 did.

A maintenance PR that changes behaviour the person would notice was planned work: it gets a story, and goes through the first lane.

### Security

A security item is a story on the board and **never becomes a GitHub issue**: an issue would publish the weakness. Reports come through private vulnerability reporting ([SECURITY.md](../SECURITY.md)).

## The PR body

In English, like the title (D33). It says what changed and why, in prose or under `## Why` / `## What`, and **how it was verified**, by the levels in [CONTRIBUTING.md](../CONTRIBUTING.md) (`npm run lint`, `npm run typecheck` and `npm test` always). A planned PR names its story (`unpivotal story <n>`) and carries `Closes #<n>` only for a GitHub issue it resolves; one that carries a decision or a design finding names it (`D78`, `UI-91`).

## Decisions: `D<n>` in PROPUESTA.md

The «Decisiones» table in [docs/PROPUESTA.md](PROPUESTA.md) is the decision record; there is no `docs/adr/`. Each row is `| D<n> | <decisión, the gist in bold> | <motivo> |`, in Spanish. A decision lands in the PR that carries it.

- **New decision:** the next free id, as a new row at the end of the table. It closes with `Decidido el <AAAA-MM-DD> (#<PR>)`, as D50 does.
- **Refinement** (the decision holds, a detail changes): the same id. Append a dated note to its Decisión cell: `Ajustada el <AAAA-MM-DD> (#<PR>): <qué cambió>`.
- **Reversal or replacement:** a new id. The old row is struck through and points forward, as D1 does: `~~<texto>~~ **Reemplazada por D<n>**: <por qué>`; its Motivo says what the new one separates or fixes.
- **Replaced in part:** the old row keeps its text and gains `**Reemplazada en parte por D<n>**: <qué parte>`; the new row says `reemplaza en parte D<m>` next to its date.
- **Fulfilled:** a decision that described a future step gets `(cumplida: D<n>)`, as D8 does.

An entry is never deleted or renumbered, and the rest of PROPUESTA.md is not rewritten to fit: only these notes change an old row. A screen-level design choice is a `UI-<n>` in the [decision history](../design/decisions-history.md), following the [recording rules](../design/DECISIONS.md#recording-a-change). It gets a `D<n>` too when it changes the product beyond the screen.
