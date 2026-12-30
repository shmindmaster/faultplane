---
type: Workflow
title: "A scenario run"
description: "From scenario files to a pass, fail or error verdict."
tags: [testing]
---

# A scenario run

Source: [runner.ts](../../src/runner.ts), [agent.ts](../../src/agent.ts). Tests: [runner.test.ts](../../test/runner.test.ts).

1. Load config and scenarios. Agent precedence: CLI flag, scenario `agent`, config `agent`.
2. For each of `repeat` attempts, build a fresh world and server on a random port.
3. For each turn: apply the user action to the backend, build the event, deliver it `deliver` times. The payload carries `scenario`, `turn`, `delivery`, `deliveryId`, `via`, `text`, `event`, `history`, `urls`.
4. Adapters: `command` (turn JSON on stdin, process tree killed on timeout), `url` (POST with `X-Faultplane-Delivery-Id`), `module` (in process). Default timeout 120 s; captured output capped at 256 KiB.
5. An agent error stops the attempt with status `error` unless `allow_agent_errors`.
6. Evaluate scenario assertions plus config assertions. None at all is a failure.
7. Scenario status: `pass` when the pass rate reaches `min_pass_rate`; `error` when nothing passed and something errored; else `fail`. The report shows the first non-passing attempt.

[report.ts](../../src/report.ts) writes terminal output, JUnit (one suite per scenario, one case per assertion) and Markdown.

A failing run in CI is triaged with the [runbook](../../docs/runbooks/ci-scenario-failure.md).
