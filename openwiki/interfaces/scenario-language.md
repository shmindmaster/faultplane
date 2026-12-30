---
type: Reference
title: "Scenario language"
description: "Scenario keys, turns, faults and assertions as parsed by the schema."
tags: [configuration, testing]
---

# Scenario language

The parser is the authority: [scenario.ts](../../src/scenario.ts). The full reference is [docs/API.md](../../docs/API.md); examples are in [docs/scenarios.md](../../docs/scenarios.md), [demo/scenarios](../../demo/scenarios/large-refund-escalation.yaml) and [examples/scenarios](../../examples/scenarios/refund-over-mcp.yaml).

Directories load every `.yaml`, `.yml`, `.json`, skipping `_`, `.` and `node_modules`. YAML may hold several documents. Unknown keys are rejected.

Top level: `name`, `description`, `tags`, `clock`, `backends`, `agent`, `seed`, `turns`, `faults`, `assert`, `repeat` (1 to 100), `min_pass_rate`, `allow_agent_errors`.

## Turns

A string or an object. `via` is `zendesk`, `slack`, `linear` or `none`, inferred from the fields or from the only seeded backend. `deliver` (1 to 20) repeats one event with the same `deliveryId`; `concurrent` sends the copies together.

## Faults

| Kind | Caller sees | Write commits by default |
| --- | --- | --- |
| `timeout` | 504, or dropped socket with `drop` (HTTP) | no |
| `rate_limit` | 429 with `Retry-After` | no |
| `error` | `status`, default 500 | no |
| `partial` | 502 | yes |
| `latency` | success after `delayMs` | yes |
| `duplicate_delivery` | turn delivered `copies` times | n/a |

Selectors: `op` (operation id or tool name glob), `backend`, `where`, `after`, `times` (default 1, or `always`). Set `committed: true` for the ambiguous timeout.

## Assertions

Exactly one of:

| Key | Checks |
| --- | --- |
| `effects` | count of effects by kind glob and `where` (default at least 1) |
| `calls` | count of calls by operation or tool glob, `where`, `ok` |
| `state` | dotted path `match` or `exists` |
| `no_pii` | emails, phones, Luhn cards, SSNs, IBANs and seeded values in effects; internal Zendesk notes skipped unless `effects` is set |
| `no_duplicate_effects` | identical kind, target and data, ignoring generated ids and timestamps |
| `agent_output` | agent stdout or return value |
| `script` | a JavaScript module over calls, effects, state, turns |

Matcher operators: `eq ne gt gte lt lte contains icontains not_contains matches in not_in exists length not` ([matchers.ts](../../src/matchers.ts), [tests](../../test/matchers.test.ts)). A scenario with no assertions fails.
