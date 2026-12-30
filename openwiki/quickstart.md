---
type: overview
title: "faultplane repository map"
description: "What faultplane is, the applications in this repository and where each behaviour lives."
tags: [architecture]
---

# faultplane repository map

faultplane runs an AI agent against local, stateful stand-ins for Zendesk, Slack, Linear and HTTP/JSON APIs, injects timeouts, 429s, 5xx, lost responses and duplicate deliveries, and asserts on the side effects the agent would have caused. It is a library, a CLI and a composite GitHub Action. There is no hosted service.

## Applications

| Application | Path | Ships as |
| --- | --- | --- |
| faultplane | [src](../src/index.ts) | npm `faultplane` (also the `fakeplane` bin), [action.yml](../action.yml) |
| replyonce | [packages/replyonce](packages/replyonce.md) | npm and PyPI `replyonce` |
| subtext-scan | [packages/subtext-scan](packages/subtext-scan.md) | npm `subtext-scan`, CLI and MCP server |
| prompt-safeguards | [packages/safeguards](packages/safeguards.md) | PyPI `prompt-safeguards`, GitHub Action |
| fakeplane shim, eval playbook | [other](packages/other.md) | rename shim; unpublished harness |

## Start here

1. [Component boundaries](architecture/system.md)
2. [A scenario run](workflows/scenario-run.md)
3. [Scenario language](interfaces/scenario-language.md)
4. [Verification](operations/verification.md)

## Core rule

A stand-in keeps state. A write that committed during an injected timeout is visible to the next read, so a blind retry produces a second effect that assertions count. The logic is in [world.ts](../src/world.ts) and tested in [world.test.ts](../test/world.test.ts).

## Repository documents

[README](../README.md) · [AGENTS](../AGENTS.md) · [docs index](../docs/README.md) · [source and test index](source-index.md)
