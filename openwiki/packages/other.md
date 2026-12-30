---
type: Application
title: "Other packages"
description: "The fakeplane rename shim, the eval playbook and retired packages."
tags: [packages]
---

# Other packages

## fakeplane shim

[packages/fakeplane-shim](../../packages/fakeplane-shim/README.md) is the final `fakeplane` release: it re-exports `faultplane` ([index.js](../../packages/fakeplane-shim/index.js)) and runs its CLI ([bin](../../packages/fakeplane-shim/bin/fakeplane.js), `FAKEPLANE_SHIM_QUIET` silences the notice). Smoke: [smoke.mjs](../../packages/fakeplane-shim/smoke.mjs). Old names: [docs/naming.md](../../docs/naming.md).

## agent-eval-playbook

[Playbook](../../packages/agent-eval-playbook/playbook.md) and a standard library [harness](../../packages/agent-eval-playbook/harness/run_evals.py). Target `stub` (default) or `openai`, which reads `OPENAI_BASE_URL` or `OPENAI_API_BASE` and `OPENAI_API_KEY`, 120 s timeout. Golden sets: [triage](../../packages/agent-eval-playbook/examples/support_triage.json), [tool calls](../../packages/agent-eval-playbook/examples/tool_call_validity.json). No CI job or release.

## Retired

[retired](../../retired/README.md): [build.py](../../retired/build.py) rebuilds the final `crewscore` and `gitpin` artifacts. It publishes nothing itself.
