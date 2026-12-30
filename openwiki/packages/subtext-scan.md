---
type: Application
title: "subtext-scan"
description: "Finds hidden text and instructions aimed at a model in PDF, DOCX, HTML and text."
tags: [security, mcp]
---

# subtext-scan

Local scanner, no model and no API key. README: [subtext-scan](../../packages/subtext-scan/README.md).

## Components

[index.mjs](../../packages/subtext-scan/src/index.mjs) detects format, scans (embedded files to depth 2) and sanitizes. Format scanners: [pdf](../../packages/subtext-scan/src/pdf.mjs), [docx](../../packages/subtext-scan/src/docx.mjs), [html](../../packages/subtext-scan/src/html.mjs), [text](../../packages/subtext-scan/src/text.mjs). Shared rules: [phrases](../../packages/subtext-scan/src/phrases.mjs), [unicode](../../packages/subtext-scan/src/unicode.mjs), thresholds in [common.mjs](../../packages/subtext-scan/src/common.mjs) (contrast 1.25, font 2 pt).

Severities: `info`, `low`, `medium`, `high`.

## Interfaces

- CLI [subtext-scan.mjs](../../packages/subtext-scan/bin/subtext-scan.mjs): `scan`, `sanitize`, `mcp [--root]`; `--fail-on` (default `high`), `--profile resume`. Exit 0, 1, 2.
- MCP [mcp.mjs](../../packages/subtext-scan/src/mcp.mjs), stdio, read only: `scan_document`, `sanitize_document`, `scan_text`.
- Library: `scan`, `sanitize`, `exceeds`.

## Guardrails

Hidden text is withheld from MCP results unless `include_text`; hash and length are returned instead. `--root` or `SUBTEXT_SCAN_ROOT` confines paths (realpath checked); without it any readable file can be named. Input limit 50 MB.

## Verify and release

`docker compose run --build --rm test` in `packages/subtext-scan`. Tests: [api](../../packages/subtext-scan/tests/api.test.mjs), [fixtures](../../packages/subtext-scan/tests/fixtures.test.mjs), [mcp](../../packages/subtext-scan/tests/mcp.test.mjs), [sanitize](../../packages/subtext-scan/tests/sanitize.test.mjs), [cli](../../packages/subtext-scan/tests/cli.test.mjs). Benchmark: [README](../../packages/subtext-scan/benchmark/README.md). Pre-commit hook: [.pre-commit-hooks.yaml](../../.pre-commit-hooks.yaml), which pins version 0.1.2 while the package is 0.2.1.
