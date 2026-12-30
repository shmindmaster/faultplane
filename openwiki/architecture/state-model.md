---
type: Architecture
title: "State model"
description: "World state, call and effect records, and per backend data."
tags: [data]
---

# State model

All state is in memory and lasts one scenario attempt (or the life of `faultplane up`). There is no database.

## Records

Defined in [types.ts](../../src/types.ts).

- `CallRecord`: sequence, virtual time, transport, operation, tool name, turn, input, output or error, status, `fault`, `committed`, `idempotencyKey`, `replayed`, effect ids.
- `Effect`: what the real system would have done: `kind`, `backend`, `target`, `data`, `callSeq`, `turn`.
- `TurnRecord`: one delivery, its `deliveryId`, agent output, error and duration.

## Dispatch order

[World.dispatch](../../src/world.ts):

1. Advance the virtual clock one second and append the call.
2. Unknown operation returns 404.
3. A write with a known idempotency key returns the cached result (`replayed`), no new effect.
4. Match the first eligible fault. A non-latency fault that is not `committed` returns the error without running the operation.
5. Run the operation. It records effects through `ctx.effect`. A committed fault then replaces the success with an error.
6. Cache the result under the idempotency key if it succeeded or committed.

Ids, timestamps and counters are deterministic (`clock` defaults to 2026-01-01).

## Backend state and assertion paths

| Backend | State | Enabled when |
| --- | --- | --- |
| Zendesk | `zendesk.tickets.<id>` (with comments), `zendesk.users.<id>`, groups | in `seed` or `backends` |
| Slack | `slack.channels.<id>.messages`, users | same |
| Linear | `linear.issues.<IDENTIFIER>` | same |
| generic | `generic.collections.<name>.<id>` | same |

With an empty seed and no `backends` list, all four are enabled ([createWorld](../../src/backends/index.ts)).

## Effect kinds

`zendesk.ticket.create|update|reply|note`, `slack.message.post|update`, `slack.reaction.add`, `linear.issue.create|update`, `linear.comment.create`, `generic.<collection>.create|update|delete`, `generic.<route or tool effect>`. Tables per operation are in [docs/API.md](../../docs/API.md).

Tests: [world.test.ts](../../test/world.test.ts).
