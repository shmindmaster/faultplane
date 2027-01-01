---
type: Operations
title: "Deployment, release and rollback"
description: "Publishing workflows and tags, running the server, and how to go back."
tags: [deployment, operations]
---

# Deployment, release and rollback

Nothing is hosted. Deployment means publishing packages and tagging the Action.

## Release

| Tag | Publishes | Workflow |
| --- | --- | --- |
| `v<version>` | npm `faultplane`, after typecheck, test and demo | [release.yml](../../.github/workflows/release.yml) |
| `replyonce-v*`, `subtext-scan-v*` | npm package | [publish-npm-packages.yml](../../.github/workflows/publish-npm-packages.yml) |
| `replyonce-py-v*`, `prompt-safeguards-v*`, `crewscore-v*` | PyPI, environment `pypi` | [publish-pypi.yml](../../.github/workflows/publish-pypi.yml) |
| none, started by hand on `main` | MCP registry entry from [server.json](../../server.json) | [publish-mcp-registry.yml](../../.github/workflows/publish-mcp-registry.yml) |

The tag must match the manifest version. For npm, an already published version passes when the packed contents are identical and fails when they differ. No workflow publishes [packages/fakeplane-shim](../../packages/fakeplane-shim/package.json). The root version appears in [package.json](../../package.json), [version.ts](../../src/version.ts) and [server.json](../../server.json). Procedure: [docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md).

## Operations

Run `faultplane up` for manual exploration and `POST /_faultplane/reset` between cases ([docs/OPERATIONS.md](../../docs/OPERATIONS.md)). Failure triage: [runbook](../../docs/runbooks/ci-scenario-failure.md).

## Rollback

Revert on `main`. npm and PyPI versions are immutable: publish a higher patch version, or have consumers pin the previous one (`npx faultplane@<version>`, the Action `version` input or a commit ref).

## Wiki upkeep

[openwiki-index.yml](../../.github/workflows/openwiki-index.yml) runs [openwiki_index.py](../../.github/openwiki_index.py) on pushes to `main` and commits `source-index.md`, or opens a pull request if the push is refused. Narrative pages are edited by hand.
