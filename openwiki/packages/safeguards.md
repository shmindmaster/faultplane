---
type: Application
title: "prompt-safeguards"
description: "Offline scorer for 23 written safeguards in agent system prompts, plus the 356 prompt study data."
tags: [ai, security]
---

# prompt-safeguards

README: [safeguards](../../packages/safeguards/README.md). Python 3.9+, no dependencies.

## Components

- Rules: [rules.py](../../packages/safeguards/scoring/rules.py) (`prompt-safeguards@0.6.0`), eight dimensions, regex only. Score is the floored mean of the dimensions.
- CLI: [cli.py](../../packages/safeguards/prompt_safeguards/cli.py): `--min-score`, `--require`, `--format text|json|markdown`, `--markdown-out`, `--no-snippets`, `--list`. Exit 0, 1 (gate failed), 2.
- Study: [score.py](../../packages/safeguards/scoring/score.py) fetches sources at pinned commits, writes [data](../../packages/safeguards/data/summary.json) and refuses output containing prompt text.
- Action: [action.yml](../../packages/safeguards/action.yml): `files`, `min-score`, `require`, `snippets`; refuses stdin and empty lists.

A matched rule shows that a safeguard is written, not that an agent obeys it. See [methodology](../../packages/safeguards/docs/METHODOLOGY.md).

## Verify and release

`docker compose run --build --rm test` and `score` in `packages/safeguards`. Tests: [cli](../../packages/safeguards/tests/test_cli.py), [dataset](../../packages/safeguards/tests/test_dataset.py). Tag `prompt-safeguards-v<version>`. The root [pyproject.toml](../../pyproject.toml) exists only for the pre-commit hook.
