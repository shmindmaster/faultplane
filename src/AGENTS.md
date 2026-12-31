# src

The root `AGENTS.md` applies.

`backends/` is Zendesk, Slack, Linear, generic HTTP, and GraphQL.
`runner.ts` seeds, delivers turns, and records effects. `assertions.ts` and
`matchers.ts` decide pass or fail. `mcp.ts` exposes the same operations as
HTTP. `pii.ts` finds contact details in effect text. Keep HTTP and MCP on
one operation id so a fault covers both. `api-diff.ts` compares two local
OpenAPI 3 files side by side and must report a remote `$ref` or an unsupported
construct as not checked when the two files differ there.

## Root contract

This file narrows the root `AGENTS.md`; the root file still applies. Repository-wide commands, safety rules and the definition of done live there.
