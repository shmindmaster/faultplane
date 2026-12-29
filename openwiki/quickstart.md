---
type: overview
title: "faultplane repository map"
description: "Source navigation, workflow boundaries and checks for faultplane."
tags: [architecture, operations]
---

# faultplane repository map

## Finding the outcome of an interrupted write

Choose a fault scenario and record the backend state before the request. If a timeout follows the write, inspect the resulting state before retrying. A missing response leaves the outcome uncertain.

### How to verify the change

Replay the same request identity, then compare with a genuinely new operation. Inspect the state transition and number of side effects in both cases.

[Implementation and test locations](source-index.md)

Start with a scenario and its stateful backend. Inject a timeout after a write and inspect the final state for duplicate side effects. Turn the failing scenario into a regression test before adopting a CI gate.

## Source guide

[README](../README.md) · [Engineering instructions](../AGENTS.md)

- [Why](../README.md#L43)
- [Quickstart (under 2 minutes)](../README.md#L49)
- [How it works](../README.md#L68)
- [A scenario](../README.md#L98)
- [Incident to regression test](../README.md#L163)
- [Block releases in CI](../README.md#L179)
- [Explore by hand](../README.md#L204)
- [Library](../README.md#L214)
- [Honest limits](../README.md#L226)
- [Name](../README.md#L238)
- [Contributing, security, license](../README.md#L244)
- [Related agent tooling (consolidated)](../README.md#L250)

## Root scripts

[package.json](../package.json) defines `build`, `typecheck`, `test`, `test:unit`. Check the script definitions and prerequisites before running them.

## Evidence

Mapped on 2026-12-29 from README blob `f0e8e3fc95972895a5705cfd42c628f0e654702a` and package manifest blob `e49690064d4e25cfacd5332cac69a2dfb5d27c20`. This guide describes repository documentation. Verify implementation and deployment separately.
