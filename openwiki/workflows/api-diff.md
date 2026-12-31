---
type: Workflow
title: "API diff"
description: "How api-diff compares two local OpenAPI 3 files and maps changes onto scenarios."
tags: [testing, openapi]
---

# API diff

Source: [api-diff.ts](../../src/api-diff.ts). Tests: [api-diff.test.ts](../../test/api-diff.test.ts) with [fixtures](../../test/fixtures/api-diff/notes-v1.json).

`faultplane api-diff <old-openapi> <new-openapi> [--scenarios <dir>] [--json]` reads two local OpenAPI 3 files (JSON or YAML) and lists changes that break a caller: operation removed, request field newly required, request field or enum value removed, a request field that gained an enum, a type change that narrows a request or widens a response, success response field removed or made optional.

`--scenarios` loads that directory and names each scenario whose text, operation id, path or `METHOD path` matches a changed operation.

The two documents are compared side by side. A local `$ref` is resolved only when that schema is reached, including cycles. Path templates that differ only in parameter names (`/notes/{id}` and `/notes/{noteId}`) are the same operation. A required request field is reported only when its parent already existed, or when the parent itself is newly required (the parent is reported once). Removing an object reports that object, not every field inside it. On a request, accepting more types is not a break and accepting fewer is; on a response, returning more types is a break and returning fewer is not. `integer` is treated as part of `number`. A missing `type` means any type. A success response enum that gains a value is not reported.

A remote `$ref`, `oneOf`, `anyOf`, `not`, conditionals, callbacks, webhooks, non-JSON content, a changed `format` or limit (`maxLength`, `pattern`, `minimum` and similar), or request `additionalProperties` that differ between the two files is reported as `not checked` and the command exits 1. The same construct on both sides is left unreported, so a file compared with itself exits 0. Exit 2 means a file could not be read.

This command does not fetch a vendor document and does not open a pull request.
