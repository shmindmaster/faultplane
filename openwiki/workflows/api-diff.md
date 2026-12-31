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

The two documents are compared side by side. A local `$ref` is resolved when that schema is reached, including cycles, keys beside the reference, YAML merge keys, and percent-encoded pointers. A referenced file may be a bare schema with no `openapi` key. Path templates that differ only in parameter names (`/notes/{id}` and `/notes/{noteId}`) are the same operation. `200` and `2XX` name the same success range. Query parameter names keep their case; header names do not. `readOnly` properties are not request fields and `writeOnly` properties are not response fields. A required request field is reported only when its parent already existed, or when the parent itself is newly required (the parent is reported once). Removing an object reports that object, not every field inside it. On a request, accepting more types is not a break and accepting fewer is; on a response, returning more types is a break and returning fewer is not. `integer` is treated as part of `number`. A missing `type` means any type. A success response enum that gains a value is not reported. A new optional request field, a new response field, a new operation, and a change to `info` or to an annotation stay exit 0.

Keys the command walks for caller breaks are `type`, `properties`, `required`, `items`, `enum` and `allOf`. `allOf` keeps every definition of a shared property or keyword, so a change in either part is seen. Any other key that differs, including a remote `$ref`, `oneOf`, `anyOf`, `not`, conditionals, `const`, `readOnly`, `writeOnly`, callbacks, webhooks, non-JSON content, `format`, limits (`maxLength`, `pattern`, `minimum` and similar), `additionalProperties` on a request or a response, `security`, `servers`, response headers, error bodies, a new success status, and parameter `style`/`explode`/`allowReserved`, is reported as `not checked` and the command exits 1. The text output names the field on each `not checked` line. A change to the values of a success response enum, or dropping that enum, is not reported. A break in a shared schema is listed for every operation that uses it. A component that no old operation refers to is noted when it changes or goes away, because it may be used by name (a security scheme, a discriminator); one that is only in the new file is not. The order of `required`, `enum` and `type` lists means nothing. The same construct on both sides is left unreported, so a file compared with itself exits 0. Exit 2 means a file could not be read.

This command does not fetch a vendor document and does not open a pull request.
