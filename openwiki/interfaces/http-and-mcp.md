---
type: Reference
title: "HTTP, MCP and control endpoints"
description: "Routes served by the stand-in server and the MCP tool surface."
tags: [api, mcp]
---

# HTTP, MCP and control endpoints

One listener on `127.0.0.1` (random port for `run`, 4010 for `up`). A trailing `.json` is ignored; malformed percent-encoded paths return `400 bad_request`. Bodies are JSON or form encoded, limited to 5 MiB. Source: [server.ts](../../src/server.ts); tests: [http.test.ts](../../test/http.test.ts).

## Backend routes

| Mounts | Routes | Errors |
| --- | --- | --- |
| `/zendesk/api/v2`, `/api/v2` | tickets list/get/create/update, comments, tags add/remove, search, users ([zendesk.ts](../../src/backends/zendesk.ts)) | `{error, description}` with status |
| `/slack/api`, `/api` | `chat.postMessage`, `chat.update`, `conversations.history|replies|list`, `reactions.add`, `users.info` ([slack.ts](../../src/backends/slack.ts)) | HTTP 200 `ok:false`; 429 and 5xx keep status |
| `/linear/graphql`, `/graphql` | `issue`, `issues`, `searchIssues`, `teams`, `viewer`, `issueCreate`, `issueUpdate`, `commentCreate` ([linear.ts](../../src/backends/linear.ts)) | GraphQL `errors`; rate limit is HTTP 400 `RATELIMITED` |
| `/generic`, plus custom paths at their literal path | collection CRUD and seeded routes ([generic.ts](../../src/backends/generic.ts)) | `{error:{code,message}}` |

`Idempotency-Key` header on a write replays the first result.

## MCP

`POST /mcp` (Streamable HTTP, JSON responses, no SSE or sessions; `GET` is 405) or stdio through `faultplane mcp`. Protocol versions 2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05. Methods: `initialize`, `ping`, `tools/list`, `tools/call`, empty `resources/list` and `prompts/list`. Writes accept an `idempotency_key` argument. Source: [mcp.ts](../../src/mcp.ts); tests with the official SDK client: [mcp.test.ts](../../test/mcp.test.ts).

Tool names: `zendesk_*`, `slack_*`, `linear_*`, `generic_list|get|create|update|delete` when collections are seeded, plus each seeded custom tool.

## Control endpoints

Under `/_faultplane` (alias `/_fakeplane`).

| Method and path | Purpose |
| --- | --- |
| `GET /`, `GET /health` | scenario, version, counts |
| `GET /state`, `/calls`, `/effects`, `/report` | recorded data |
| `POST /reset` | rebuild from seed |
| `POST /faults` | replace fault rules (not schema validated) |
| `POST /turn` | apply a user turn, return the event |
| `POST /assert` | evaluate assertions against current state; `script` assertions get `400 script_not_allowed` |

`reset`, `turn` and `assert` need hooks that only `up` installs; otherwise they return 501.
