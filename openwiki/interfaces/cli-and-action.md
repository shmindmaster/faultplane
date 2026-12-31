---
type: Reference
title: "CLI, library and GitHub Action"
description: "Commands, exit codes, config files, environment variable names and the composite action."
tags: [api, cli]
---

# CLI, library and GitHub Action

## Commands

[cli.ts](../../src/cli.ts), tested in [cli.test.ts](../../test/cli.test.ts).

| Command | Does |
| --- | --- |
| `run [paths]` | Run scenarios (default `scenarios/`). `--agent`, `--agent-url`, `--agent-module`, `--junit`, `--json`, `--markdown`, `--repeat`, `--filter`, `--bail`, `--verbose`, `--quiet`, `--config` |
| `up` | Serve backends on `127.0.0.1:4010`. `--scenario`, `--port`, `--host`, `--record` |
| `mcp` | Same tools as an MCP server over stdio. `--scenario`, `--record` |
| `report` | Read a running `up` server; `--url`, `--assert`, `--json` (outputs one JSON document including `ok` and `assertions` when `--assert` is set; exits 2 with one stderr line on non-2xx or non-JSON responses). `script` assertions run in this process |
| `from-trace` | See [from-trace](../workflows/from-trace.md). `-o`, `--name`, `--no-redact` |
| `api-diff` | See [API diff](../workflows/api-diff.md). `<old-openapi> <new-openapi>`, `--scenarios`, `--json` |
| `validate` | Schema check without running |
| `demo` | Naive agent must fail, careful agent must pass ([demo](../../demo/scenarios/refund-duplicate-webhook.yaml)) |
| `init [dir]` | Starter scenario, config and agent |

Exit codes: 0 passed, 1 a scenario or assertion failed or `api-diff` found a breaking change or a construct that differed and was not checked, 2 usage or config error.

## Config file

First of `faultplane.config.{yaml,yml,json}`, then `fakeplane.config.*`, in the working directory, or `--config`. Keys: `agent`, `assert` (appended to every scenario), `repeat`, `scenarios` ([ConfigSchema](../../src/scenario.ts)).

## Environment names

Set for the agent ([agent.ts](../../src/agent.ts)): `FAULTPLANE_URL`, `FAULTPLANE_MCP_URL`, `FAULTPLANE_ZENDESK_URL`, `FAULTPLANE_SLACK_URL`, `FAULTPLANE_LINEAR_URL`, `FAULTPLANE_GENERIC_URL`, `FAULTPLANE_SCENARIO`, `FAULTPLANE_TURN_INDEX`, `FAULTPLANE_DELIVERY_ID`. Each is duplicated as `FAKEPLANE_*`. A command agent also inherits the parent environment. Output colour follows `FORCE_COLOR` and `NO_COLOR` ([report.ts](../../src/report.ts)).

## Library

Exports are listed in [index.ts](../../src/index.ts): `createWorld`, `World`, `FaultplaneServer`, `McpHandler`, loaders, `runScenarios`, report formatters, `parseTrace`, `traceToScenario`, matchers and PII scanners.

## GitHub Action

[action.yml](../../action.yml) is composite. With `version` empty it builds from the action source; otherwise it runs that npm version (0.0.x and 0.1.x select `fakeplane`). Inputs: `scenarios`, `agent`, `config`, `repeat`, `junit` (default `fakeplane-junit.xml`), `json`, `version`, `working-directory`. Output: `exit-code`. It appends Markdown to the job summary.
