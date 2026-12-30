---
type: Security
title: "Access and safety"
description: "Trust boundaries of the stand-in server, scenario files, redaction and secrets."
tags: [security]
---

# Access and safety

## Authentication

There is none. The stand-in server accepts any token and checks no `Origin` or `Host` ([server.ts](../../src/server.ts)). It binds `127.0.0.1` unless `up --host` says otherwise; the control API can read all recorded data and replace faults.

## Scenario files are code

`agent.command` runs through a shell ([agent.ts](../../src/agent.ts)) and `script` assertions and `agent.module` import JavaScript. Run only trusted scenarios.

## No real providers

Backends never call Zendesk, Slack or Linear. Writes are recorded as effects.

## Personal data

`no_pii` masks matched values in failure messages ([assertions.ts](../../src/assertions.ts)). Full values remain in `--json` reports, `--record` files and the control API. Detection is pattern matching and misses names and addresses. Fixtures and demo data are generated.

## Repository secrets

No stored publish tokens: npm and PyPI use OIDC trusted publishing ([release.yml](../../.github/workflows/release.yml), [publish-pypi.yml](../../.github/workflows/publish-pypi.yml)). Policy: [SECURITY.md](../../SECURITY.md), [docs/SECURITY.md](../../docs/SECURITY.md).
