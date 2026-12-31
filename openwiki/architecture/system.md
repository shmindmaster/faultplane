---
type: Architecture
title: "Component boundaries"
description: "Modules of the root package and how a call flows through them."
tags: [architecture]
---

# Component boundaries

```mermaid
flowchart LR
  CLI[cli.ts / action.yml] --> R[runner.ts]
  R --> A[agent.ts]
  A -->|turn JSON| Agent((agent under test))
  Agent -->|HTTP| S[server.ts]
  Agent -->|MCP| M[mcp.ts]
  S --> W[world.ts dispatch]
  M --> W
  W --> B[backends]
  R --> E[assertions.ts] --> Rep[report.ts]
```

| Module | Owns | Tests |
| --- | --- | --- |
| [scenario.ts](../../src/scenario.ts) | zod schema, YAML/JSON loading, config file, turn channel inference | [runner.test.ts](../../test/runner.test.ts) |
| [runner.ts](../../src/runner.ts) | builds a world and server per attempt, delivers turns, scores | [runner.test.ts](../../test/runner.test.ts) |
| [agent.ts](../../src/agent.ts) | command, URL and JS module adapters, timeouts, environment | [runner.test.ts](../../test/runner.test.ts), [compat.test.ts](../../test/compat.test.ts) |
| [world.ts](../../src/world.ts) | operation registry, faults, idempotency, call and effect log, virtual clock | [world.test.ts](../../test/world.test.ts) |
| [backends](../../src/backends/index.ts) | [zendesk](../../src/backends/zendesk.ts), [slack](../../src/backends/slack.ts), [linear](../../src/backends/linear.ts) with a small [GraphQL reader](../../src/backends/graphql.ts), [generic](../../src/backends/generic.ts) | [world.test.ts](../../test/world.test.ts), [http.test.ts](../../test/http.test.ts) |
| [server.ts](../../src/server.ts) | one HTTP listener for every backend, MCP and control paths | [http.test.ts](../../test/http.test.ts) |
| [mcp.ts](../../src/mcp.ts) | JSON-RPC tool server over HTTP and stdio | [mcp.test.ts](../../test/mcp.test.ts) |
| [assertions.ts](../../src/assertions.ts), [matchers.ts](../../src/matchers.ts), [pii.ts](../../src/pii.ts) | verdicts and redaction | [matchers.test.ts](../../test/matchers.test.ts) |
| [report.ts](../../src/report.ts) | terminal, JUnit, Markdown | [runner.test.ts](../../test/runner.test.ts), [color.test.ts](../../test/color.test.ts) |
| [trace.ts](../../src/trace.ts) | production trace to scenario | [trace.test.ts](../../test/trace.test.ts) |
| [api-diff.ts](../../src/api-diff.ts) | local OpenAPI 3 caller-breaking diff | [api-diff.test.ts](../../test/api-diff.test.ts) |

Each backend exposes `Operation` objects (stable id, write flag, optional MCP tool) and HTTP routes that map onto them. Both transports call `World.dispatch`, so one fault rule covers HTTP and MCP.
