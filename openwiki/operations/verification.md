---
type: Testing
title: "Verification"
description: "Commands and CI jobs that prove the behaviour."
tags: [testing, ci]
---

# Verification

## Root package

```text
docker compose run --build --rm test
docker compose run --rm typecheck
```

`npm test` builds then runs Vitest ([package.json](../../package.json), [compose.yaml](../../compose.yaml), [Dockerfile](../../infra/docker/Dockerfile), Node 22).

| Test | Covers |
| --- | --- |
| [world](../../test/world.test.ts) | state, faults, idempotency, backends, GraphQL reader |
| [http](../../test/http.test.ts), [mcp](../../test/mcp.test.ts) | transports |
| [runner](../../test/runner.test.ts) | demo agents, adapters, schema errors |
| [matchers](../../test/matchers.test.ts), [trace](../../test/trace.test.ts) | matchers, PII, trace conversion |
| [api-diff](../../test/api-diff.test.ts) | OpenAPI 3 caller-breaking changes, `$ref` fan-out, `allOf` fan-out, cycles, path rename, type direction, remote `$ref`, mutation walk of rich 3.0 and 3.1 documents, scenarios |
| [cli](../../test/cli.test.ts), [compat](../../test/compat.test.ts), [color](../../test/color.test.ts) | commands, `fakeplane` aliases |

## CI

- [ci.yml](../../.github/workflows/ci.yml): the two compose commands, and an Action job where the careful agent passes and the naive agent must fail.
- [packages.yml](../../.github/workflows/packages.yml): replyonce (Postgres and Redis, TypeScript and Python), subtext-scan (tests, gate on a hostile fixture, fixture reproducibility, packed smoke), safeguards (tests, re-score drift check, Action self-test).

A change to behaviour needs a test, and a new scenario needs an assertion.
