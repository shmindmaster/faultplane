---
type: guide
title: Source and test index
description: Tracked implementation, checks and operating documentation by area.
---

# Source and test index

[Wiki home](index.md)

Use the area and test links together. Categories follow path names. Fingerprints cover all matched Git blobs in each row, including files beyond the examples. They identify changes, not passing tests or deployed state.

## .github

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Delivery | 7 | [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) · [`.github/workflows/release.yml`](../.github/workflows/release.yml) · [`.github/workflows/packages.yml`](../.github/workflows/packages.yml) · [`.github/workflows/publish-pypi.yml`](../.github/workflows/publish-pypi.yml) · [`.github/workflows/openwiki-index.yml`](../.github/workflows/openwiki-index.yml) | `7fb1ad3def57d997` |
| Documentation | 1 | [`.github/pull_request_template.md`](../.github/pull_request_template.md) | `da2042ee31445018` |
| Implementation | 1 | [`.github/openwiki_index.py`](../.github/openwiki_index.py) | `d1e63ef75600a2ea` |

## Root

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Documentation | 6 | [`ROADMAP.md`](../ROADMAP.md) · [`SECURITY.md`](../SECURITY.md) · [`CHANGELOG.md`](../CHANGELOG.md) · [`GOVERNANCE.md`](../GOVERNANCE.md) · [`CONTRIBUTING.md`](../CONTRIBUTING.md) | `f9a8deb0574ac57c` |
| Implementation | 1 | [`vitest.config.ts`](../vitest.config.ts) | `35a7a1a53ebc94e5` |
| Project files | 5 | [`README.md`](../README.md) · [`package.json`](../package.json) · [`pyproject.toml`](../pyproject.toml) · [`AGENTS.md`](../AGENTS.md) · [`CLAUDE.md`](../CLAUDE.md) | `9b628d66cc90dd03` |

## demo

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Implementation | 2 | [`demo/agents/naive.mjs`](../demo/agents/naive.mjs) · [`demo/agents/careful.mjs`](../demo/agents/careful.mjs) | `9038b7030569d399` |

## docs

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Documentation | 18 | [`docs/API.md`](../docs/API.md) · [`docs/DATA.md`](../docs/DATA.md) · [`docs/naming.md`](../docs/naming.md) · [`docs/PRODUCT.md`](../docs/PRODUCT.md) · [`docs/TESTING.md`](../docs/TESTING.md) | `263e58bec2213b1c` |
| Operations | 2 | [`docs/DEPLOYMENT.md`](../docs/DEPLOYMENT.md) · [`docs/runbooks/ci-scenario-failure.md`](../docs/runbooks/ci-scenario-failure.md) | `e2189a1343457a22` |
| Project files | 6 | [`docs/README.md`](../docs/README.md) · [`docs/product/README.md`](../docs/product/README.md) · [`docs/runbooks/README.md`](../docs/runbooks/README.md) · [`docs/development/README.md`](../docs/development/README.md) · [`docs/architecture/README.md`](../docs/architecture/README.md) | `13898bcdd3f82d26` |

## examples

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Implementation | 2 | [`examples/_shared/mcp-http.mjs`](../examples/_shared/mcp-http.mjs) · [`examples/mcp-client/agent.mjs`](../examples/mcp-client/agent.mjs) | `91d0ee39088043a9` |
| Models | 2 | [`examples/openai/agent.mjs`](../examples/openai/agent.mjs) · [`examples/anthropic/agent.mjs`](../examples/anthropic/agent.mjs) | `3ad59295ef05cea8` |
| Project files | 1 | [`examples/README.md`](../examples/README.md) | `2db68f0e52f6f6cb` |

## infra

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Project files | 2 | [`infra/AGENTS.md`](../infra/AGENTS.md) · [`infra/docker/Dockerfile`](../infra/docker/Dockerfile) | `cff74d294b45dad0` |

## packages

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Project files | 1 | [`packages/README.md`](../packages/README.md) | `46e0d401b9ba077b` |

## packages/agent-eval-playbook

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Project files | 1 | [`packages/agent-eval-playbook/README.md`](../packages/agent-eval-playbook/README.md) | `1d9979c822821a1c` |
| Tests | 4 | [`packages/agent-eval-playbook/playbook.md`](../packages/agent-eval-playbook/playbook.md) · [`packages/agent-eval-playbook/harness/run_evals.py`](../packages/agent-eval-playbook/harness/run_evals.py) · [`packages/agent-eval-playbook/benchmarks/BENCHMARKS.md`](../packages/agent-eval-playbook/benchmarks/BENCHMARKS.md) · [`packages/agent-eval-playbook/benchmarks/run_benchmark.py`](../packages/agent-eval-playbook/benchmarks/run_benchmark.py) | `6876151c532f2145` |

## packages/fakeplane-shim

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Implementation | 4 | [`packages/fakeplane-shim/index.js`](../packages/fakeplane-shim/index.js) · [`packages/fakeplane-shim/index.d.ts`](../packages/fakeplane-shim/index.d.ts) · [`packages/fakeplane-shim/smoke.mjs`](../packages/fakeplane-shim/smoke.mjs) · [`packages/fakeplane-shim/bin/fakeplane.js`](../packages/fakeplane-shim/bin/fakeplane.js) | `7553bd9757e2f971` |
| Project files | 2 | [`packages/fakeplane-shim/README.md`](../packages/fakeplane-shim/README.md) · [`packages/fakeplane-shim/package.json`](../packages/fakeplane-shim/package.json) | `1857ee5a0c6ee15c` |

## packages/replyonce

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Documentation | 12 | [`packages/replyonce/SECURITY.md`](../packages/replyonce/SECURITY.md) · [`packages/replyonce/CHANGELOG.md`](../packages/replyonce/CHANGELOG.md) · [`packages/replyonce/CONTRIBUTING.md`](../packages/replyonce/CONTRIBUTING.md) · [`packages/replyonce/docs/API.md`](../packages/replyonce/docs/API.md) · [`packages/replyonce/docs/DATA.md`](../packages/replyonce/docs/DATA.md) | `a86e9983acf9bbff` |
| Implementation | 33 | [`packages/replyonce/src/index.ts`](../packages/replyonce/src/index.ts) · [`packages/replyonce/src/adapters/index.ts`](../packages/replyonce/src/adapters/index.ts) · [`packages/replyonce/tsup.config.ts`](../packages/replyonce/tsup.config.ts) · [`packages/replyonce/vitest.config.ts`](../packages/replyonce/vitest.config.ts) · [`packages/replyonce/src/cli.ts`](../packages/replyonce/src/cli.ts) | `4ac520b973c2bc51` |
| Models | 2 | [`packages/replyonce/examples/bullmq-worker.ts`](../packages/replyonce/examples/bullmq-worker.ts) · [`packages/replyonce/src/adapters/bullmq.ts`](../packages/replyonce/src/adapters/bullmq.ts) | `8538e35957a4c152` |
| Operations | 1 | [`packages/replyonce/docs/DEPLOYMENT.md`](../packages/replyonce/docs/DEPLOYMENT.md) | `366b382ad05a042e` |
| Project files | 10 | [`packages/replyonce/README.md`](../packages/replyonce/README.md) · [`packages/replyonce/package.json`](../packages/replyonce/package.json) · [`packages/replyonce/python/README.md`](../packages/replyonce/python/README.md) · [`packages/replyonce/python/pyproject.toml`](../packages/replyonce/python/pyproject.toml) · [`packages/replyonce/AGENTS.md`](../packages/replyonce/AGENTS.md) | `c662f276bfb690dc` |
| Tests | 20 | [`packages/replyonce/test/smoke.cjs`](../packages/replyonce/test/smoke.cjs) · [`packages/replyonce/test/smoke.mjs`](../packages/replyonce/test/smoke.mjs) · [`packages/replyonce/test/helpers.ts`](../packages/replyonce/test/helpers.ts) · [`packages/replyonce/test/cli.test.ts`](../packages/replyonce/test/cli.test.ts) · [`packages/replyonce/test/key.test.ts`](../packages/replyonce/test/key.test.ts) | `45ec1516f74ec21e` |

## packages/safeguards

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Documentation | 12 | [`packages/safeguards/SCORER.md`](../packages/safeguards/SCORER.md) · [`packages/safeguards/docs/DATA.md`](../packages/safeguards/docs/DATA.md) · [`packages/safeguards/docs/PRODUCT.md`](../packages/safeguards/docs/PRODUCT.md) · [`packages/safeguards/docs/RESULTS.md`](../packages/safeguards/docs/RESULTS.md) · [`packages/safeguards/docs/TESTING.md`](../packages/safeguards/docs/TESTING.md) | `1e6b71e62e516888` |
| Implementation | 3 | [`packages/safeguards/hf/space/index.html`](../packages/safeguards/hf/space/index.html) · [`packages/safeguards/scoring/rules.py`](../packages/safeguards/scoring/rules.py) · [`packages/safeguards/scoring/score.py`](../packages/safeguards/scoring/score.py) | `56794ce79772ffdb` |
| Models | 3 | [`packages/safeguards/prompt_safeguards/cli.py`](../packages/safeguards/prompt_safeguards/cli.py) · [`packages/safeguards/prompt_safeguards/__init__.py`](../packages/safeguards/prompt_safeguards/__init__.py) · [`packages/safeguards/prompt_safeguards/__main__.py`](../packages/safeguards/prompt_safeguards/__main__.py) | `35187d304184b74c` |
| Operations | 1 | [`packages/safeguards/docs/DEPLOYMENT.md`](../packages/safeguards/docs/DEPLOYMENT.md) | `0077e7c0a467eeae` |
| Project files | 12 | [`packages/safeguards/README.md`](../packages/safeguards/README.md) · [`packages/safeguards/pyproject.toml`](../packages/safeguards/pyproject.toml) · [`packages/safeguards/hf/README.md`](../packages/safeguards/hf/README.md) · [`packages/safeguards/hf/space/README.md`](../packages/safeguards/hf/space/README.md) · [`packages/safeguards/examples/refund-bot/README.md`](../packages/safeguards/examples/refund-bot/README.md) | `de7edc1a726aa2c5` |
| Tests | 2 | [`packages/safeguards/tests/test_cli.py`](../packages/safeguards/tests/test_cli.py) · [`packages/safeguards/tests/test_dataset.py`](../packages/safeguards/tests/test_dataset.py) | `e01847497d05a9f1` |

## packages/subtext-scan

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Documentation | 13 | [`packages/subtext-scan/SECURITY.md`](../packages/subtext-scan/SECURITY.md) · [`packages/subtext-scan/CHANGELOG.md`](../packages/subtext-scan/CHANGELOG.md) · [`packages/subtext-scan/CONTRIBUTING.md`](../packages/subtext-scan/CONTRIBUTING.md) · [`packages/subtext-scan/CODE_OF_CONDUCT.md`](../packages/subtext-scan/CODE_OF_CONDUCT.md) · [`packages/subtext-scan/docs/API.md`](../packages/subtext-scan/docs/API.md) | `0615af55d191546d` |
| Implementation | 23 | [`packages/subtext-scan/src/index.mjs`](../packages/subtext-scan/src/index.mjs) · [`packages/subtext-scan/src/index.d.ts`](../packages/subtext-scan/src/index.d.ts) · [`packages/subtext-scan/benchmark/hf/space/index.html`](../packages/subtext-scan/benchmark/hf/space/index.html) · [`packages/subtext-scan/src/mcp.mjs`](../packages/subtext-scan/src/mcp.mjs) · [`packages/subtext-scan/src/pdf.mjs`](../packages/subtext-scan/src/pdf.mjs) | `d0bb8e4a85d36600` |
| Operations | 2 | [`packages/subtext-scan/docs/DEPLOYMENT.md`](../packages/subtext-scan/docs/DEPLOYMENT.md) · [`packages/subtext-scan/benchmark/build_release.py`](../packages/subtext-scan/benchmark/build_release.py) | `4a72a039a2efdb33` |
| Project files | 12 | [`packages/subtext-scan/README.md`](../packages/subtext-scan/README.md) · [`packages/subtext-scan/package.json`](../packages/subtext-scan/package.json) · [`packages/subtext-scan/benchmark/README.md`](../packages/subtext-scan/benchmark/README.md) · [`packages/subtext-scan/benchmark/hf/space/README.md`](../packages/subtext-scan/benchmark/hf/space/README.md) · [`packages/subtext-scan/benchmark/hf/dataset/README.md`](../packages/subtext-scan/benchmark/hf/dataset/README.md) | `279c4aa4ae9319ac` |
| Tests | 8 | [`packages/subtext-scan/tests/api.test.mjs`](../packages/subtext-scan/tests/api.test.mjs) · [`packages/subtext-scan/tests/cli.test.mjs`](../packages/subtext-scan/tests/cli.test.mjs) · [`packages/subtext-scan/tests/mcp.test.mjs`](../packages/subtext-scan/tests/mcp.test.mjs) · [`packages/subtext-scan/tests/types.check.ts`](../packages/subtext-scan/tests/types.check.ts) · [`packages/subtext-scan/tests/phrases.test.mjs`](../packages/subtext-scan/tests/phrases.test.mjs) | `a5708b169c9fbbf0` |

## retired

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Implementation | 1 | [`retired/build.py`](../retired/build.py) | `b0c344e43b81e9ad` |
| Project files | 3 | [`retired/README.md`](../retired/README.md) · [`retired/gitpin/README.md`](../retired/gitpin/README.md) · [`retired/crewscore/README.md`](../retired/crewscore/README.md) | `a2bab420dcd133a2` |

## src

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Implementation | 24 | [`src/index.ts`](../src/index.ts) · [`src/server.ts`](../src/server.ts) · [`src/backends/index.ts`](../src/backends/index.ts) · [`src/cli.ts`](../src/cli.ts) · [`src/mcp.ts`](../src/mcp.ts) | `79c20af257276951` |
| Project files | 1 | [`src/AGENTS.md`](../src/AGENTS.md) | `cc6a18522b77f60a` |

## test

| Area | Files | Entry points | Fingerprint |
|---|---:|---|---|
| Tests | 10 | [`test/cli.test.ts`](../test/cli.test.ts) · [`test/mcp.test.ts`](../test/mcp.test.ts) · [`test/http.test.ts`](../test/http.test.ts) · [`test/color.test.ts`](../test/color.test.ts) · [`test/trace.test.ts`](../test/trace.test.ts) | `daeafaacf9dddd59` |

## Maintenance

Run `python3 .github/openwiki_index.py` after committing source changes. Use `--check` to detect drift. Review the affected narrative pages against the implementation and tests when a fingerprint changes. This index covers tracked source, tests, docs and delivery files. It excludes datasets, generated assets and private evidence.
