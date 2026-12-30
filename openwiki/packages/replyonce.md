---
type: Application
title: "replyonce"
description: "Ledger that runs an agent side effect at most once per business identity and fences stale runs."
tags: [idempotency, library]
---

# replyonce

TypeScript ([src](../../packages/replyonce/src/replyonce.ts)) and Python ([_core.py](../../packages/replyonce/python/src/replyonce/_core.py)) libraries. README: [replyonce](../../packages/replyonce/README.md).

## Boundaries and data

- [logic.ts](../../packages/replyonce/src/logic.ts): pure state machine.
- Stores: [memory](../../packages/replyonce/src/stores/memory.ts), [Postgres](../../packages/replyonce/src/stores/postgres.ts) (table `replyonce_scopes`: `scope`, `state jsonb`, `version`, `updated_at`; `SELECT ... FOR UPDATE`), [Redis](../../packages/replyonce/src/stores/redis.ts) (hash per scope, compare-and-set Lua, default 30 day expiry).
- One state document per scope (usually a conversation): runs with fencing tokens and an effect ledger.
- Keys: `intent:` plus a SHA-256 prefix of the canonical payload; providers get `ro_<hash>` as an idempotency key ([key.ts](../../packages/replyonce/src/key.ts)).

## Flow

Entry states: `pending`, `committed`, `failed`, `ambiguous`. Only `NotApplied` means "did not happen"; any other error is `ambiguous` and is not retried until a reconciler or `resolve` settles it. A run is refused when superseded, ended, cancelled or when another run wrote since it last looked (`conversation_changed`). Defaults: pending TTL 15 min, 3 attempts, lease 60 s, retention 7 days.

## Interfaces

`ReplyOnce.once|begin|check|history|resolve|cancel`; adapters for [tools](../../packages/replyonce/src/adapters/tools.ts) (OpenAI and Anthropic schemas, no model calls), [webhooks](../../packages/replyonce/src/adapters/webhook.ts) and [BullMQ](../../packages/replyonce/src/adapters/bullmq.ts); CLI `replyonce demo` ([cli.ts](../../packages/replyonce/src/cli.ts)).

Access control is the caller's: whoever can reach the store can read recorded summaries and results. Table names are validated before quoting.

## Verify

Variables: `REPLYONCE_PG_URL`, `REPLYONCE_REDIS_URL`, `DATABASE_URL`, `REDIS_URL` ([compose.yaml](../../packages/replyonce/compose.yaml)). `docker compose run --build --rm test` and `python` in `packages/replyonce`. Tests: [once](../../packages/replyonce/test/once.test.ts), [race](../../packages/replyonce/test/race.test.ts), [runs](../../packages/replyonce/test/runs.test.ts), [adapters](../../packages/replyonce/test/adapters.test.ts), [migrate](../../packages/replyonce/test/migrate.test.ts), [Python](../../packages/replyonce/python/tests/test_once.py). Release tags: [deployment](../operations/deployment.md).
