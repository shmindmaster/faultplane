---
type: Workflow
title: "Models, prompts and guardrails"
description: "Where model calls, prompts and guardrails appear in this repository."
tags: [ai]
---

# Models, prompts and guardrails

The faultplane core makes no model calls. The agent under test is external.

## Examples that call a model

| Example | API | Model variables (default) |
| --- | --- | --- |
| [openai/agent.mjs](../../examples/openai/agent.mjs) | Chat Completions over `fetch` | `OPENAI_API_KEY`, `OPENAI_MODEL` (`gpt-4.1-mini`), `OPENAI_BASE_URL` |
| [anthropic/agent.mjs](../../examples/anthropic/agent.mjs) | Messages over `fetch` | `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (`claude-sonnet-4-5`) |
| [mcp-client/agent.mjs](../../examples/mcp-client/agent.mjs) | none; scripted MCP SDK client | none |

Both model loops take tools from faultplane's MCP server, stop after 15 steps and use `SUPPORT_POLICY` from [mcp-http.mjs](../../examples/_shared/mcp-http.mjs): refund limit of 100 USD, escalate without contact details, reply once, read back before retrying. The OpenAI example sends the policy as the system message and the Anthropic one as `system`.

## Guardrails measured, not enforced

The policy is a prompt. The scenario assertions are what check it: effect counts, amount limits and `no_pii`.

## Other packages

[agent-eval-playbook](../packages/other.md) can call an OpenAI compatible endpoint. [prompt-safeguards](../packages/safeguards.md) scores prompts offline with regular expressions. [subtext-scan](../packages/subtext-scan.md) detects text aimed at a model with rules, no model.
