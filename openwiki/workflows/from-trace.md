---
type: Workflow
title: "Trace to regression test"
description: "How from-trace converts a captured transcript or OTLP trace into a scenario."
tags: [testing, traces]
---

# Trace to regression test

Source: [trace.ts](../../src/trace.ts). Tests: [trace.test.ts](../../test/trace.test.ts) with [fixtures](../../test/fixtures/otlp-duplicate-refund.json).

Accepted input: OTLP JSON (`resourceSpans`), a span array, OpenAI chat or Responses items, Anthropic messages, `{ events }`, and JSONL of those.

Output:

- User turns; the same message from another delivery becomes `deliver: n`.
- Unknown tools become `generic` tools with inferred schema and recorded responses. Built-in tool names and Zendesk, Slack and Linear URLs map to the stateful backends.
- One fault per failed call. A timeout on a write is `committed: true`.
- Starter assertions: write count no higher than the distinct payloads, no duplicates, no PII, and a `TODO` outcome.
- Emails, phones, cards, SSNs and IBANs are replaced unless `--no-redact`.

Read or write classification is by tool name, and redaction is regex based. Review the file before committing it and replace the `TODO`.
